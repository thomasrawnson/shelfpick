import { EntitlementsProvider } from "./entitlements";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";

import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";

import { SessionExpiredError } from "./api/request";
import RetryNotice from "./components/ui/RetryNotice";
import BrandLogo from "./components/ui/BrandLogo";
import { getMe, refreshSession, sendFeedback } from "./api/client";
import { isUnreachableError } from "./offline/connectivity";
import { clearAllSavedCopies } from "./offline/cache";
import { clearPlayQueue } from "./offline/play-queue";
import { clearPlayPhotos } from "./play-photos";
import { PlaySyncProvider } from "./offline/PlaySyncProvider";
import { clearSessionUser, saveSessionUser, savedSessionUser } from "./offline/session-user";
import { clearTonightSkips } from "./picker-skips";
import { createDeviceStore } from "./offline/store";
import NeedsConnection from "./components/offline/NeedsConnection";
import PendingBanner from "./components/offline/PendingBanner";
import { clearQueuedFeedback, flushFeedbackOutbox } from "./feedback";

import { clearToken, restoreToken, type AuthUser } from "./auth";

import AuthView from "./components/AuthView";

import CollectionView, {
  type CollectionScrollPositions,
  type CollectionSection,
  type CollectionUiState,
} from "./components/CollectionView";

import DiscoverView from "./components/DiscoverView";

import InsightsView from "./components/InsightsView";
import AllPlayers from "./components/players/AllPlayers";
import PlayerProfile from "./components/players/PlayerProfile";

import GameNightGuestVotingView from "./components/GameNightGuestVotingView";

import OnboardingView from "./components/OnboardingView";
import OnboardingAccountOptions from "./components/OnboardingAccountOptions";

import SetupView from "./components/SetupView";
import SettingsView from "./components/SettingsView";
import SettingsSectionView from "./components/SettingsSectionView";
import { logoutAllSessions } from "./api/client";
import ProComparisonView from "./components/ProComparisonView";
import StatsTitle from "./components/stats/StatsTitle";
import { clearRememberedStats } from "./components/stats/useStats";
import LiveTimerIndicator from "./components/LiveTimerIndicator";
import LiveTimerView from "./components/LiveTimerView";
import { markWhatsNewSeen } from "./whats-new";
import { LiveTimerProvider } from "./live-timer";

import AppNavigation, { type AppView } from "./components/AppNavigation";

import TonightView from "./components/TonightView";
import PlaysView from "./components/PlaysView";

import ForgotPasswordView from "./components/ForgotPasswordView";

import ResetPasswordView from "./components/ResetPasswordView";

import VerifyEmailView from "./components/VerifyEmailView";
import LegalDraftView from "./components/LegalDraftView";
import {
  LEGAL_DRAFTS_ENABLED,
  type LegalDraftKind,
} from "./legal-drafts";

import {
  APP_PATHS,
  appViewForPath,
  shelfGamePath,
  shelfPath,
  isIncompleteOnboardingPath,
  isProtectedAppPath,
  legacyRedirect,
  gameNightJoinToken,
  openedFromApp,
  playerIdFromParam,
  safeReturnPath,
  wishlistGamePath,
} from "./routes";

import { listenForAppLinks, nativeAppLinks } from "./timer-link";
import "./App.css";

type NavigationState = {
  from?: string;
  detailOrigin?: "collection";
  focusAccountOptions?: boolean;
};

type CollectionRouteProps = {
  uiState: CollectionUiState;
  onUiStateChange: Dispatch<SetStateAction<CollectionUiState>>;
  scrollContainerRef: React.RefObject<HTMLElement | null>;
  scrollPositionsRef: React.RefObject<CollectionScrollPositions>;
};

function pageShell(content: React.ReactNode) {
  return (
    <main className="app-shell">
      <section className="phone">{content}</section>
    </main>
  );
}

// Back from a page under Stats: step back when it was opened inside the app, else go to Stats.
function useStatsBack() {
  const navigate = useNavigate();
  const location = useLocation();
  return useCallback(() => {
    if (openedFromApp(location.state)) navigate(-1);
    else navigate(APP_PATHS.stats);
  }, [location.state, navigate]);
}

function PlayerRoute({
  profilePlayerId,
  onOpenGame,
}: {
  profilePlayerId: number | null;
  onOpenGame: (bggId: number) => void;
}) {
  const playerId = playerIdFromParam(useParams().playerId);
  const onBack = useStatsBack();
  if (playerId === null) return <Navigate to={APP_PATHS.statsPlayers} replace />;
  return (
    <PlayerProfile
      playerId={playerId}
      profilePlayerId={profilePlayerId}
      onBack={onBack}
      onOpenGame={onOpenGame}
    />
  );
}

function AllPlayersRoute({ profilePlayerId }: { profilePlayerId: number | null }) {
  const onBack = useStatsBack();
  return <AllPlayers profilePlayerId={profilePlayerId} onBack={onBack} />;
}

function CollectionRoute({
  uiState,
  onUiStateChange,
  scrollContainerRef,
  scrollPositionsRef,
}: CollectionRouteProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const wildcard = useParams()["*"] ?? "";

  let section: CollectionSection | null = null;
  let gameBggId: number | null = null;
  let wishlistGameBggId: number | null = null;
  let validRoute = true;

  if (wildcard === "owned") {
    section = "owned";
  } else if (wildcard === "want-to-play") {
    section = "wishlist";
  } else if (wildcard === "ranking") {
    section = "ranking";
  } else if (wildcard.startsWith("owned/")) {
    const gameIdText = wildcard.slice("owned/".length);
    const parsedGameId = Number(gameIdText);

    if (
      /^\d+$/.test(gameIdText) &&
      Number.isSafeInteger(parsedGameId) &&
      parsedGameId > 0
    ) {
      section = "owned";
      gameBggId = parsedGameId;
    } else {
      validRoute = false;
    }
  } else if (wildcard.startsWith("want-to-play/")) {
    const gameIdText = wildcard.slice("want-to-play/".length);
    const parsedGameId = Number(gameIdText);

    if (
      /^\d+$/.test(gameIdText) &&
      Number.isSafeInteger(parsedGameId) &&
      parsedGameId > 0
    ) {
      section = "wishlist";
      wishlistGameBggId = parsedGameId;
    } else {
      validRoute = false;
    }
  } else if (wildcard !== "") {
    validRoute = false;
  }

  useEffect(() => {
    if (section && uiState.section !== section) {
      onUiStateChange((current) => ({
        ...current,
        section,
      }));
    }
  }, [onUiStateChange, section, uiState.section]);

  const handleGameUnavailable = useCallback(() => {
    navigate(APP_PATHS.shelfOwned, { replace: true });
  }, [navigate]);

  const handleCloseGame = useCallback(() => {
    const navigationState = location.state as NavigationState | null;

    if (navigationState?.detailOrigin === "collection") {
      navigate(-1);
      return;
    }

    navigate(APP_PATHS.shelfOwned);
  }, [location.state, navigate]);

  const handleOpenWishlistGame = useCallback(
    (bggId: number) => {
      navigate(wishlistGamePath(bggId), {
        state: {
          detailOrigin: "collection",
        } satisfies NavigationState,
      });
    },
    [navigate],
  );

  const handleCloseWishlistGame = useCallback(() => {
    navigate(APP_PATHS.shelfWishlist);
  }, [navigate]);

  const handleWishlistGameUnavailable = useCallback(() => {
    navigate(APP_PATHS.shelfWishlist, { replace: true });
  }, [navigate]);

  const handleWishlistGameConverted = useCallback(
    (bggId: number) => {
      navigate(shelfGamePath(bggId), { replace: true });
    },
    [navigate],
  );

  if (wildcard === "") {
    return <Navigate to={shelfPath(uiState.section)} replace />;
  }

  if (!validRoute || section === null) {
    return <Navigate to={APP_PATHS.shelfOwned} replace />;
  }

  return (
    <CollectionView
      uiState={{
        ...uiState,
        section,
      }}
      onUiStateChange={onUiStateChange}
      scrollContainerRef={scrollContainerRef}
      scrollPositionsRef={scrollPositionsRef}
      gameBggId={gameBggId}
      wishlistGameBggId={wishlistGameBggId}
      onOpenGame={(bggId) => {
        navigate(shelfGamePath(bggId), {
          state: {
            detailOrigin: "collection",
          } satisfies NavigationState,
        });
      }}
      onCloseGame={handleCloseGame}
      onGameUnavailable={handleGameUnavailable}
      onOpenWishlistGame={handleOpenWishlistGame}
      onCloseWishlistGame={handleCloseWishlistGame}
      onWishlistGameUnavailable={handleWishlistGameUnavailable}
      onWishlistGameConverted={handleWishlistGameConverted}
      onSectionChange={(nextSection) => {
        navigate(shelfPath(nextSection));
      }}
      onBrowseDiscover={() => {
        navigate(APP_PATHS.discover);
      }}
    />
  );
}

function App() {
  const navigate = useNavigate();
  const location = useLocation();

  // shelfpick://timer from the Lock Screen or Dynamic Island opens the timer.
  useEffect(
    () => listenForAppLinks(nativeAppLinks, (path) => navigate(path, { replace: window.location.pathname === path })),
    [navigate],
  );

  const [user, setUser] = useState<AuthUser | null>(null);

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [restoreError, setRestoreError] = useState("");
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const [sessionExpired, setSessionExpired] = useState(false);

  const [collectionUiState, setCollectionUiState] = useState<CollectionUiState>(
    {
      section: "owned",
      search: "",
      sort: "name",
      playFilter: "all",
    },
  );

  const collectionScrollPositions = useRef<CollectionScrollPositions>({
    owned: 0,
    wishlist: 0,
    ranking: 0,
  });

  const appScrollRef = useRef<HTMLElement | null>(null);

  const resetCollectionUiState = useCallback(() => {
    setCollectionUiState({
      section: "owned",
      search: "",
      sort: "name",
      playFilter: "all",
    });

    collectionScrollPositions.current = {
      owned: 0,
      wishlist: 0,
      ranking: 0,
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      try {
        if (!(await restoreToken())) return;
        const currentUser = await getMe();

        if (active) setUser(currentUser);
      } catch (err) {
        // No connection: open with the profile saved on this device. The server still checks the
        // session on the first request that reaches it.
        const offlineUser = isUnreachableError(err) ? savedSessionUser() : null;
        if (offlineUser) {
          if (active) setUser(offlineUser);
        } else if (active && !(err instanceof SessionExpiredError)) {
          setRestoreError(err instanceof Error ? err.message : "Couldn't restore your session.");
        }
      } finally {
        if (active) setCheckingAuth(false);
      }
    }

    void restoreSession();
    return () => { active = false; };
  }, [restoreAttempt]);

  // Keep the profile for opening offline; it is removed on sign-out.
  useEffect(() => {
    if (user) saveSessionUser(user);
  }, [user]);

  const userId = user?.id;

  // Renew the session on opening the app and on each return to it. A failed renewal changes nothing:
  // the next one tries again, and an expired or revoked session is handled like any other 401.
  useEffect(() => {
    if (userId === undefined) return;
    const renew = () => {
      if (document.visibilityState === "visible") void refreshSession().catch(() => {});
    };
    renew();
    window.addEventListener("online", renew);
    document.addEventListener("visibilitychange", renew);
    return () => {
      window.removeEventListener("online", renew);
      document.removeEventListener("visibilitychange", renew);
    };
  }, [userId]);

  // Feedback written offline is sent once this account is signed in and online.
  useEffect(() => {
    if (userId === undefined) return;
    const flush = () => { void flushFeedbackOutbox(userId, sendFeedback); };
    flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [userId]);

  useEffect(() => {
    function handleAuthExpired() {
      setSessionExpired(true);
      setRestoreError("");
      const from = isProtectedAppPath(location.pathname)
        ? `${location.pathname}${location.search}`
        : null;

      resetCollectionUiState();
      clearSessionUser();
      clearTonightSkips();
      clearAllSavedCopies();
      clearRememberedStats();
      setUser(null);

      navigate(APP_PATHS.login, {
        replace: true,
        state: from ? { from } : null,
      });
    }

    window.addEventListener("boardgamepicker-auth-expired", handleAuthExpired);

    return () => {
      window.removeEventListener(
        "boardgamepicker-auth-expired",
        handleAuthExpired,
      );
    };
  }, [location.pathname, location.search, navigate, resetCollectionUiState]);

  const navigationState = location.state as NavigationState | null;

  const intendedRoute = safeReturnPath(navigationState?.from);

  function handleAuthenticated(nextUser: AuthUser) {
    setSessionExpired(false);
    resetCollectionUiState();
    setUser(nextUser);

    if (!nextUser.onboarding_completed) {
      navigate(APP_PATHS.onboarding, {
        replace: true,
        state: intendedRoute ? { from: intendedRoute } : null,
      });
      return;
    }

    navigate(intendedRoute ?? APP_PATHS.tonight, { replace: true });
  }

  // Signing out removes the saved copies of the shelf and the saved profile. Plays that have not
  // synced stay on the device for this account, so signing back in does not lose them.
  function finishLogout() {
    setSessionExpired(false);
    resetCollectionUiState();
    clearSessionUser();
    clearTonightSkips();
    clearAllSavedCopies();
    clearRememberedStats();
    setUser(null);
    navigate(APP_PATHS.login, { replace: true });
  }

  // Deleting the account deletes everything it left on the device, including unsynced plays.
  function finishAccountDeletion(deletedUserId: number) {
    void clearPlayQueue(createDeviceStore(), deletedUserId);
    void clearPlayPhotos(deletedUserId);
    finishLogout();
  }

  async function handleLogout() {
    await clearToken();
    finishLogout();
  }

  async function handleLogoutAll() {
    await logoutAllSessions();
    await handleLogout();
  }

  function navigateToView(nextView: AppView) {
    navigate(APP_PATHS[nextView]);
  }

  function openOwnedCollectionGame(bggId: number) {
    setCollectionUiState((current) => ({
      ...current,
      section: "owned",
    }));
    navigate(shelfGamePath(bggId));
  }

  const guestVotingToken = gameNightJoinToken(location.pathname);

  const legalDraftKind: LegalDraftKind | null =
    location.pathname === APP_PATHS.privacyDraft
      ? "privacy"
      : location.pathname === APP_PATHS.termsDraft
        ? "terms"
        : null;

  if (legalDraftKind && LEGAL_DRAFTS_ENABLED) {
    return pageShell(
      <LegalDraftView
        kind={legalDraftKind}
        backTo={user ? APP_PATHS.settingsHelp : APP_PATHS.login}
      />,
    );
  }

  if (guestVotingToken) {
    return pageShell(<GameNightGuestVotingView joinToken={guestVotingToken} />);
  }

  const legacyTarget = legacyRedirect(location.pathname, location.search);
  if (legacyTarget) {
    return <Navigate to={legacyTarget} replace state={location.state} />;
  }

  if (location.pathname === APP_PATHS.forgotPassword) {
    return pageShell(<ForgotPasswordView />);
  }

  if (location.pathname === APP_PATHS.resetPassword) {
    return pageShell(<ResetPasswordView />);
  }

  if (location.pathname === APP_PATHS.verifyEmail) {
    return pageShell(<VerifyEmailView />);
  }

  if (checkingAuth) {
    return pageShell(
      <section className="auth-loading">
        <BrandLogo />

        <h1>Loading...</h1>
      </section>,
    );
  }

  if (restoreError) {
    return pageShell(<section className="auth-loading">
      <BrandLogo /><h1>Let’s reconnect</h1>
      <p>Your saved session is still available.</p>
      <RetryNotice message={restoreError} onRetry={() => {
        setCheckingAuth(true); setRestoreError(""); setRestoreAttempt(current => current + 1);
      }} />
      <button className="ghost-button" onClick={() => { setRestoreError(""); handleLogout(); }}>Log in instead</button>
    </section>);
  }
  if (!user) {
    if (location.pathname !== APP_PATHS.login) {
      const from = isProtectedAppPath(location.pathname)
        ? `${location.pathname}${location.search}`
        : null;

      return (
        <Navigate to={APP_PATHS.login} replace state={from ? { from } : null} />
      );
    }

    return pageShell(<AuthView onAuthenticated={handleAuthenticated} sessionExpired={sessionExpired} />);
  }

  if (!user.onboarding_completed) {
    const isAccountOptionsRoute = location.pathname === APP_PATHS.onboardingAccount;

    if (!isIncompleteOnboardingPath(location.pathname)) {
      const from = isProtectedAppPath(location.pathname)
        ? `${location.pathname}${location.search}`
        : intendedRoute;

      return (
        <Navigate
          to={APP_PATHS.onboarding}
          replace
          state={from ? { from } : null}
        />
      );
    }

    return pageShell(
      <>
        <OnboardingView
          displayName={user.display_name}
          hidden={isAccountOptionsRoute}
          restoreAccountOptionsFocus={navigationState?.focusAccountOptions === true}
          onComplete={(updatedUser) => {
            // Everything is new to a new account, so the update dialog waits for the next version.
            markWhatsNewSeen();
            setUser(updatedUser);
            navigate(intendedRoute ?? APP_PATHS.tonight, { replace: true });
          }}
        />
        {isAccountOptionsRoute && <OnboardingAccountOptions
          onLogout={handleLogout}
          onAccountDeleted={() => finishAccountDeletion(user.id)}
        />}
      </>,
    );
  }

  if (
    location.pathname === APP_PATHS.login ||
    location.pathname === APP_PATHS.onboarding
  ) {
    return <Navigate to={intendedRoute ?? APP_PATHS.tonight} replace />;
  }

  const view = appViewForPath(location.pathname);

  return (
    <PlaySyncProvider userId={user.id}>
    <main className="app-shell">
      <EntitlementsProvider entitlements={user.entitlements}>
      <LiveTimerProvider enabled={user.entitlements.includes("live_play_enhancements")}>
      <section className={`phone app-phone${["shelf", "plays", "discover", "stats"].includes(view) || location.pathname === APP_PATHS.settingsPro ? " app-phone-wide" : ""}`} ref={appScrollRef}>
        <div className="app-content">
          <PendingBanner />
          <div key={view}>
          <Routes>
            <Route
              path={`${APP_PATHS.tonight}/*`}
              element={
                <NeedsConnection feature="Tonight">
                <TonightView
                  defaultPlayers={user.preferred_player_count}
                  defaultTime={user.preferred_play_time}
                  defaultPlayStyle={user.preferred_play_style ?? null}
                  gameNightEnabled={user.entitlements.includes("game_night_basic")}
                  votingEnabled={user.entitlements.includes("game_night_enhanced")}
                  onViewGame={openOwnedCollectionGame}
                  onViewShelf={() => navigate(APP_PATHS.shelfOwned)}
                  onUnlockPro={() => navigate(APP_PATHS.settingsPro, { state: { paywallEntry: "group_vote" } })}
                />
                </NeedsConnection>
              }
            />

            <Route
              path={`${APP_PATHS.shelf}/*`}
              element={
                <CollectionRoute
                  uiState={collectionUiState}
                  onUiStateChange={setCollectionUiState}
                  scrollContainerRef={appScrollRef}
                  scrollPositionsRef={collectionScrollPositions}
                />
              }
            />

            <Route
              path={APP_PATHS.plays}
              element={<PlaysView onOpenGame={openOwnedCollectionGame} />}
            />

            <Route
              path={APP_PATHS.liveTimer}
              element={<LiveTimerView onBack={() => navigate(-1)} />}
            />

            <Route
              path={APP_PATHS.discover}
              element={
                <NeedsConnection feature="Discover">
                <DiscoverView
                  personalized={user.entitlements.includes("personalized_discover")}
                  onViewWishlist={() => {
                    navigate(APP_PATHS.shelfWishlist);
                  }}
                  onUnlockPro={() => navigate(APP_PATHS.settingsPro, { state: { paywallEntry: "discover" } })}
                  onPersonalize={() => navigate(APP_PATHS.settingsProfile)}
                />
                </NeedsConnection>
              }
            />

            <Route
              path={APP_PATHS.stats}
              element={
                <NeedsConnection feature="Stats" offlineHeading={<StatsTitle title="Stats needs a connection" />}>
                <InsightsView
                  onOpenGame={openOwnedCollectionGame}
                  onOpenCollection={() => navigate(APP_PATHS.shelfOwned)}
                  onOpenPicker={() => navigate(APP_PATHS.tonight)}
                />
                </NeedsConnection>
              }
            />

            <Route
              path={APP_PATHS.statsPlayers}
              element={<AllPlayersRoute profilePlayerId={user.profile_player_id} />}
            />

            <Route
              path={`${APP_PATHS.statsPlayers}/:playerId`}
              element={
                <NeedsConnection feature="Player stats">
                  <PlayerRoute
                    profilePlayerId={user.profile_player_id}
                    onOpenGame={openOwnedCollectionGame}
                  />
                </NeedsConnection>
              }
            />

            <Route path={APP_PATHS.settings} element={<SettingsView user={user} />} />
            <Route
              path={APP_PATHS.settingsProfile}
              element={<SettingsSectionView section="profile" user={user} onUserChange={setUser}
                onAccountDeleted={() => { clearQueuedFeedback(user.id); finishAccountDeletion(user.id); }} onLogout={handleLogout} onLogoutAll={handleLogoutAll} />}
            />
            {([
              [APP_PATHS.settingsPreferences, "preferences"],
              [APP_PATHS.settingsPlaces, "places"],
              [APP_PATHS.settingsCollectionData, "collection-data"],
              [APP_PATHS.settingsImport, "import"],
              [APP_PATHS.settingsWhatsNew, "whats-new"],
              [APP_PATHS.settingsHelp, "help"],
            ] as const).map(([path, section]) => <Route key={path} path={path}
              element={<SettingsSectionView section={section} user={user} onUserChange={setUser} />} />)}

            <Route
              path={APP_PATHS.settingsPro}
              element={<ProComparisonView user={user} onUserChange={setUser} />}
            />

            <Route
              path={APP_PATHS.setup}
              element={
                <>
                  <SetupView
                    initialUsername={user.bgg_username}
                    onUsernameChange={(username) => {
                      setUser({
                        ...user,
                        bgg_username: username,
                      });
                    }}
                  />

                  <div className="account-panel">
                    <div>
                      <p className="account-label">Signed in as</p>

                      <strong>{user.display_name ?? user.email}</strong>

                      <span>{user.email}</span>
                    </div>

                    <button
                      type="button"
                      className="logout-button"
                      onClick={handleLogout}
                    >
                      Log out
                    </button>
                  </div>
                </>
              }
            />

            <Route
              path="/"
              element={<Navigate to={APP_PATHS.tonight} replace />}
            />

            <Route
              path="*"
              element={<Navigate to={APP_PATHS.tonight} replace />}
            />
          </Routes>
          </div>
        </div>

        {location.pathname !== APP_PATHS.liveTimer && (
          <LiveTimerIndicator onOpen={() => navigate(APP_PATHS.liveTimer)} />
        )}

        <AppNavigation view={view} onChangeView={navigateToView} />
      </section>
      </LiveTimerProvider>
      </EntitlementsProvider>
    </main>
    </PlaySyncProvider>
  );
}

export default App;

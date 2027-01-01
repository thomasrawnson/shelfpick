from datetime import datetime, timezone
import secrets
import uuid

from sqlalchemy import (
    CheckConstraint,
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Table,
    Text,
    UniqueConstraint,
    func,
    text,
)

from sqlalchemy.orm import (
    Mapped,
    mapped_column,
    relationship,
)

from database.connection import Base


game_categories = Table(
    "game_categories",
    Base.metadata,
    Column(
        "game_id",
        ForeignKey(
            "games.id",
            ondelete="CASCADE",
        ),
        primary_key=True,
    ),
    Column(
        "category_id",
        ForeignKey(
            "categories.id",
            ondelete="CASCADE",
        ),
        primary_key=True,
    ),
)


game_mechanics = Table(
    "game_mechanics",
    Base.metadata,
    Column(
        "game_id",
        ForeignKey(
            "games.id",
            ondelete="CASCADE",
        ),
        primary_key=True,
    ),
    Column(
        "mechanic_id",
        ForeignKey(
            "mechanics.id",
            ondelete="CASCADE",
        ),
        primary_key=True,
    ),
)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    email: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        nullable=False,
        index=True,
    )

    display_name: Mapped[str | None] = mapped_column(
        String(100),
    )

    bgg_username: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True,
    )

    onboarding_completed: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false",
    )
    preferred_player_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    preferred_play_time: Mapped[int | None] = mapped_column(Integer, nullable=True)
    preferred_play_style: Mapped[str | None] = mapped_column(String(16), nullable=True)
    profile_player_id: Mapped[int | None] = mapped_column(
        ForeignKey(
            "players.id", ondelete="SET NULL", use_alter=True,
            name="fk_users_profile_player_id",
        ), nullable=True,
    )
    profile_player = relationship("Player", foreign_keys=[profile_player_id], post_update=True)

    tier: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        default="FREE",
        server_default="FREE",
    )

    # Identifies this account to the purchase provider (RevenueCat app user
    # ID) without exposing the email address or the internal numeric ID.
    public_id: Mapped[str] = mapped_column(
        String(36),
        nullable=False,
        unique=True,
        default=lambda: str(uuid.uuid4()),
    )

    purchase_entitlement: Mapped["PurchaseEntitlement | None"] = relationship(
        "PurchaseEntitlement",
        uselist=False,
        lazy="selectin",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    password_hash: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    email_verified_at: Mapped[
        datetime | None
        ] = mapped_column(
            DateTime(timezone=True),
            nullable=True,
        )

    token_version: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    
    user_games = relationship(
        "UserGame",
        back_populates="user",
        cascade="all, delete-orphan",
    )

    wishlist_games = relationship(
        "UserWishlistGame",
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    players = relationship(
        "Player",
        back_populates="user",
        cascade="all, delete-orphan",
        foreign_keys="Player.user_id",
    )

    picker_sessions = relationship(
        "PickerSession",
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

class AuthToken(Base):
    __tablename__ = "auth_tokens"

    __table_args__ = (
        Index(
            "ix_auth_tokens_lookup",
            "token_hash",
            "purpose",
        ),
        Index(
            "ix_auth_tokens_expires_at",
            "expires_at",
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey(
            "users.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    token_hash: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
    )

    purpose: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
    )

    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )

    used_at: Mapped[
        datetime | None
    ] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )


class PurchaseEntitlement(Base):
    """Pro access bought in the App Store, as last verified with RevenueCat.

    Only the server writes this row, from RevenueCat's own subscriber record.
    Manual and test Pro grants stay on ``users.tier`` and are not touched here.
    """

    __tablename__ = "purchase_entitlements"

    __table_args__ = (
        CheckConstraint(
            "status IN ('ACTIVE', 'EXPIRED', 'REVOKED')",
            name="ck_purchase_entitlements_status",
        ),
        CheckConstraint(
            "plan IN ('LIFETIME', 'YEARLY')",
            name="ck_purchase_entitlements_plan",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    status: Mapped[str] = mapped_column(String(10), nullable=False)
    plan: Mapped[str] = mapped_column(String(10), nullable=False)
    product_id: Mapped[str] = mapped_column(String(120), nullable=False)
    store: Mapped[str | None] = mapped_column(String(24), nullable=True)
    environment: Mapped[str] = mapped_column(String(12), nullable=False)
    # Null for a lifetime purchase.
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True,
    )
    last_synced_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(),
    )

    def is_active(self, now: datetime | None = None) -> bool:
        if self.status != "ACTIVE":
            return False
        if self.expires_at is None:
            return True
        expires_at = self.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        return expires_at > (now or datetime.now(timezone.utc))


class Feedback(Base):
    """A feature idea, problem report or note sent from Settings."""

    __tablename__ = "feedback"

    __table_args__ = (
        CheckConstraint(
            "type IN ('feature', 'problem', 'other')",
            name="ck_feedback_type",
        ),
        Index("ix_feedback_user_created", "user_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
    )
    type: Mapped[str] = mapped_column(String(12), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    wants_reply: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false",
    )
    app_version: Mapped[str | None] = mapped_column(String(20), nullable=True)
    build: Mapped[str | None] = mapped_column(String(20), nullable=True)
    os: Mapped[str | None] = mapped_column(String(40), nullable=True)
    device: Mapped[str | None] = mapped_column(String(40), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(),
    )


class AuthRateLimit(Base):
    __tablename__ = "auth_rate_limits"

    __table_args__ = (
        UniqueConstraint(
            "scope",
            "key_hash",
            name="uq_auth_rate_limits_scope_key",
        ),
        Index(
            "ix_auth_rate_limits_updated_at",
            "updated_at",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    scope: Mapped[str] = mapped_column(String(32), nullable=False)
    key_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    window_started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False,
    )
    request_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0",
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False,
    )


class UserOperationLease(Base):
    __tablename__ = "user_operation_leases"

    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "operation",
            name="uq_user_operation_leases_user_operation",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    operation: Mapped[str] = mapped_column(String(32), nullable=False)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False,
    )
    lease_expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False,
    )
    lease_token: Mapped[str] = mapped_column(
        String(64), nullable=False,
        default=lambda: secrets.token_urlsafe(24),
    )


class OperationLeaseSlot(Base):
    __tablename__ = "operation_lease_slots"

    operation: Mapped[str] = mapped_column(
        String(32), primary_key=True,
    )
    slot: Mapped[int] = mapped_column(Integer, primary_key=True)
    owner_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    lease_expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False,
    )
    lease_token: Mapped[str | None] = mapped_column(
        String(64), nullable=True,
    )
class UserGame(Base):
    __tablename__ = "user_games"

    user_id: Mapped[int] = mapped_column(
        ForeignKey(
            "users.id",
            ondelete="CASCADE",
        ),
        primary_key=True,
    )

    game_id: Mapped[int] = mapped_column(
        ForeignKey(
            "games.id",
            ondelete="CASCADE",
        ),
        primary_key=True,
    )

    source: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="bgg",
        server_default="bgg",
    )


    added_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    user = relationship(
        "User",
        back_populates="user_games",
    )

    game = relationship(
        "Game",
        back_populates="user_games",
    )


class UserWishlistGame(Base):
    __tablename__ = "user_wishlist_games"

    user_id: Mapped[int] = mapped_column(
        ForeignKey(
            "users.id",
            ondelete="CASCADE",
        ),
        primary_key=True,
    )

    game_id: Mapped[int] = mapped_column(
        ForeignKey(
            "games.id",
            ondelete="CASCADE",
        ),
        primary_key=True,
    )

    added_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    user = relationship(
        "User",
        back_populates="wishlist_games",
    )

    game = relationship(
        "Game",
        back_populates="wishlist_users",
    )


class Game(Base):
    __tablename__ = "games"

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    bgg_id: Mapped[int] = mapped_column(
        Integer,
        unique=True,
        nullable=False,
    )

    name: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )

    year_published: Mapped[int | None] = mapped_column(
        Integer,
    )

    min_players: Mapped[int | None] = mapped_column(
        Integer,
    )

    max_players: Mapped[int | None] = mapped_column(
        Integer,
    )

    best_player_counts: Mapped[list[int]] = mapped_column(
        JSON,
        nullable=False,
        default=list,
    )

    recommended_player_counts: Mapped[list[int]] = mapped_column(
        JSON,
        nullable=False,
        default=list,
    )

    player_count_poll: Mapped[list[dict]] = mapped_column(
        JSON,
        nullable=False,
        default=list,
    )

    min_play_time: Mapped[int | None] = mapped_column(
        Integer,
    )

    max_play_time: Mapped[int | None] = mapped_column(
        Integer,
    )

    min_age: Mapped[int | None] = mapped_column(
        Integer,
    )

    min_age_checked: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
    )

    complexity: Mapped[float | None] = mapped_column(
        Float,
    )

    rating: Mapped[float | None] = mapped_column(
        Float,
    )

    is_expansion: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
    )

    expansion_checked: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
    )

    designers: Mapped[list[str]] = mapped_column(
        JSON,
        nullable=False,
        default=list,
    )

    publishers: Mapped[list[str]] = mapped_column(
        JSON,
        nullable=False,
        default=list,
    )

    credits_checked: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
    )

    # Temporary compatibility field.
    # Ownership will move entirely to UserGame.
    owned: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
    )

    image_url: Mapped[str | None] = mapped_column(
        String(500),
    )

    thumbnail_url: Mapped[str | None] = mapped_column(
        String(500),
    )

    categories = relationship(
        "Category",
        secondary=game_categories,
        lazy="selectin",
    )

    mechanics = relationship(
        "Mechanic",
        secondary=game_mechanics,
        lazy="selectin",
    )

    user_games = relationship(
        "UserGame",
        back_populates="game",
        cascade="all, delete-orphan",
    )

    wishlist_users = relationship(
        "UserWishlistGame",
        back_populates="game",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

class Player(Base):
    __tablename__ = "players"

    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "normalized_name",
            name="uq_players_user_normalized_name",
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey(
            "users.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    name: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
    )

    normalized_name: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
    )

    avatar_key: Mapped[str] = mapped_column(
        String(16), nullable=False, default="forest", server_default="forest",
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    user = relationship(
        "User",
        back_populates="players",
        foreign_keys=[user_id],
    )

    participants = relationship(
        "PlayParticipant",
        back_populates="player",
    )


class Place(Base):
    """A saved place to pick when logging a play (SP-PLAYERS-PLACES-01).

    Matched to plays by ``normalized_name`` only: a play keeps its own
    ``location`` text, and deleting a place never changes a play.
    """

    __tablename__ = "places"

    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "normalized_name",
            name="uq_places_user_normalized_name",
        ),
        # At most one home place per account.
        Index(
            "uq_places_user_home",
            "user_id",
            unique=True,
            postgresql_where=text("is_home"),
            sqlite_where=text("is_home"),
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # Same length as plays.location, so any play's place can be saved.
    name: Mapped[str] = mapped_column(String(200), nullable=False)

    normalized_name: Mapped[str] = mapped_column(String(200), nullable=False)

    is_home: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default="false",
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )


class Play(Base):
    __tablename__ = "plays"

    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "source",
            "source_play_id",
            name=(
                "uq_plays_user_source_play_id"
            ),
        ),
        # A play logged on the device carries a random id, so a retry after a
        # lost response finds the play it already created (SP-NATIVE-01c).
        UniqueConstraint(
            "user_id",
            "client_id",
            name="uq_plays_user_client_id",
        ),
        Index(
            "ix_plays_user_id_played_at",
            "user_id",
            "played_at",
        ),
        CheckConstraint(
            "outcome_type IN "
            "('competitive', 'cooperative', 'team', 'solo')",
            name="ck_plays_outcome_type",
        ),
        CheckConstraint(
            "coop_result IN ('won', 'lost')",
            name="ck_plays_coop_result",
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey(
            "users.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    game_id: Mapped[int] = mapped_column(
        ForeignKey(
            "games.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    player_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    played_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    duration_minutes: Mapped[int | None] = mapped_column(
        Integer,
    )

    location: Mapped[str | None] = mapped_column(
        String(200), nullable=True,
    )

    timer_session_id: Mapped[str | None] = mapped_column(
        String(36), nullable=True, unique=True,
    )

    client_id: Mapped[str | None] = mapped_column(
        String(36), nullable=True,
    )

    source: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        server_default="app",
    )

    source_play_id: Mapped[str | None] = mapped_column(
        String(100),
    )

    outcome_type: Mapped[str] = mapped_column(
        String(12),
        nullable=False,
        server_default="competitive",
    )

    # Shared result for cooperative and solo plays; null when unknown.
    coop_result: Mapped[str | None] = mapped_column(
        String(4),
        nullable=True,
    )

    # The automa's score in a solo play; null when there was none. It is not a
    # participant, so it never counts as a player or in anyone's stats.
    solo_opponent_score: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )

    # The level a solo play was played on, in the player's own words ("Hard",
    # "Automa Eagle"); null when none was given.
    solo_difficulty: Mapped[str | None] = mapped_column(
        String(40),
        nullable=True,
    )

    notes: Mapped[str | None] = mapped_column(
        String(2000), nullable=True,
    )

    # The scoresheet and exact sheet version the breakdowns were entered on.
    # Null for plays logged with plain scores.
    scoresheet_id: Mapped[int | None] = mapped_column(
        ForeignKey("scoresheets.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    scoresheet_version: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )

    # True when the player set the winners, ranks or result by hand instead
    # of taking the scoresheet's calculated result.
    result_overridden: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default="false",
    )

    participants = relationship(
        "PlayParticipant",
        back_populates="play",
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class LivePlayTimer(Base):
    __tablename__ = "live_play_timers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    public_id: Mapped[str] = mapped_column(String(36), nullable=False, unique=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True, index=True,
    )
    game_id: Mapped[int] = mapped_column(
        ForeignKey("games.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    status: Mapped[str] = mapped_column(String(12), nullable=False)
    accumulated_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    running_since: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    draft_data: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())

    game = relationship("Game")

class PlayParticipant(Base):
    __tablename__ = "play_participants"

    __table_args__ = (
        CheckConstraint(
            "rank IS NULL OR rank > 0",
            name="ck_play_participants_rank_positive",
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    play_id: Mapped[int] = mapped_column(
        ForeignKey(
            "plays.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    name: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
    )

    score: Mapped[float | None] = mapped_column(
        Float,
    )

    is_winner: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
    )

    team: Mapped[str | None] = mapped_column(
        String(50),
        nullable=True,
    )

    # 1 is first place; equal ranks are a tie.
    rank: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )

    role: Mapped[str | None] = mapped_column(
        String(50),
        nullable=True,
    )

    # Scoresheet entries by category id; null for plain-score plays.
    score_breakdown: Mapped[dict | None] = mapped_column(
        JSON,
        nullable=True,
    )

    play = relationship(
        "Play",
        back_populates="participants",
    )

    player_id: Mapped[int | None] = mapped_column(
        ForeignKey(
            "players.id",
            ondelete="SET NULL",
        ),
        nullable=True,
        index=True,
    )

    player = relationship(
        "Player",
        back_populates="participants",
    )


class PickerSession(Base):
    __tablename__ = "picker_sessions"

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    public_id: Mapped[str] = mapped_column(
        String(36),
        unique=True,
        nullable=False,
        index=True,
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey(
            "users.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    criteria: Mapped[dict] = mapped_column(
        JSON,
        nullable=False,
    )

    recommendation_bgg_ids: Mapped[list[int]] = mapped_column(
        JSON,
        nullable=False,
        default=list,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    user = relationship(
        "User",
        back_populates="picker_sessions",
    )

    events = relationship(
        "PickerEvent",
        back_populates="session",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class PickerEvent(Base):
    __tablename__ = "picker_events"

    __table_args__ = (
        Index(
            "ix_picker_events_session_created_at",
            "picker_session_id",
            "created_at",
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    picker_session_id: Mapped[int] = mapped_column(
        ForeignKey(
            "picker_sessions.id",
            ondelete="CASCADE",
        ),
        nullable=False,
    )

    event_type: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
    )

    bgg_id: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )

    position: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    session = relationship(
        "PickerSession",
        back_populates="events",
    )


class GameNightVotingSession(Base):
    __tablename__ = "game_night_voting_sessions"

    __table_args__ = (
        Index(
            "ix_game_night_voting_sessions_expires_at",
            "expires_at",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    public_id: Mapped[str] = mapped_column(
        String(36), unique=True, nullable=False, index=True,
    )
    join_token_hash: Mapped[str] = mapped_column(
        String(64), unique=True, nullable=False, index=True,
    )
    host_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    status: Mapped[str] = mapped_column(
        String(12), nullable=False, default="open", server_default="open",
    )
    candidates: Mapped[list[dict]] = mapped_column(JSON, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False,
    )
    closed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(),
    )


class GameNightGuest(Base):
    __tablename__ = "game_night_guests"

    __table_args__ = (
        UniqueConstraint(
            "session_id", "credential_hash",
            name="uq_game_night_guest_session_credential",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    public_id: Mapped[str] = mapped_column(
        String(36), unique=True, nullable=False, index=True,
    )
    session_id: Mapped[int] = mapped_column(
        ForeignKey("game_night_voting_sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    credential_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    display_name: Mapped[str] = mapped_column(String(40), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(),
    )


class GameNightBallot(Base):
    __tablename__ = "game_night_ballots"

    __table_args__ = (
        UniqueConstraint(
            "session_id", "guest_id",
            name="uq_game_night_ballot_session_guest",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    session_id: Mapped[int] = mapped_column(
        ForeignKey("game_night_voting_sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    guest_id: Mapped[int] = mapped_column(
        ForeignKey("game_night_guests.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    candidate_bgg_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(),
        onupdate=func.now(),
    )


class GameRanking(Base):
    __tablename__ = "game_rankings"

    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "game_id",
            name="uq_game_rankings_user_game",
        ),
        Index(
            "ix_game_rankings_user_rating",
            "user_id",
            "rating",
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey(
            "users.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    game_id: Mapped[int] = mapped_column(
        ForeignKey(
            "games.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    rating: Mapped[float] = mapped_column(
        Float,
        nullable=False,
        default=1500.0,
        server_default="1500",
    )

    comparisons_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )

    wins: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )

    losses: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )

    excluded: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default="false",
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )


class GameComparison(Base):
    __tablename__ = "game_comparisons"

    __table_args__ = (
        Index(
            "ix_game_comparisons_user_created_at",
            "user_id",
            "created_at",
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey(
            "users.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    winner_game_id: Mapped[int] = mapped_column(
        ForeignKey(
            "games.id",
            ondelete="CASCADE",
        ),
        nullable=False,
    )

    loser_game_id: Mapped[int] = mapped_column(
        ForeignKey(
            "games.id",
            ondelete="CASCADE",
        ),
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

class Category(Base):
    __tablename__ = "categories"

    id = Column(
        Integer,
        primary_key=True,
    )

    name = Column(
        String(100),
        unique=True,
        nullable=False,
        index=True,
    )


class Mechanic(Base):
    __tablename__ = "mechanics"

    id = Column(
        Integer,
        primary_key=True,
    )

    name = Column(
        String(100),
        unique=True,
        nullable=False,
        index=True,
    )


class Scoresheet(Base):
    """A scoring template: built in (no owner) or built by one user.

    ``schema`` holds the current version; every version, including the
    current one, is kept in ``scoresheet_versions`` so plays logged on an
    older version stay readable and editable.
    """

    __tablename__ = "scoresheets"

    __table_args__ = (
        Index(
            "uq_scoresheets_builtin_bgg_game_id",
            "bgg_game_id",
            unique=True,
            postgresql_where=text("owner_user_id IS NULL"),
            sqlite_where=text("owner_user_id IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    bgg_game_id: Mapped[int | None] = mapped_column(
        Integer, nullable=True, index=True,
    )

    owner_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )

    schema: Mapped[dict] = mapped_column(JSON, nullable=False)

    format_version: Mapped[int] = mapped_column(Integer, nullable=False)

    version: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1, server_default="1",
    )

    # Deleting a custom sheet archives it so plays logged on it still read.
    archived_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )


class ScoresheetVersion(Base):
    __tablename__ = "scoresheet_versions"

    __table_args__ = (
        UniqueConstraint(
            "scoresheet_id",
            "version",
            name="uq_scoresheet_versions_sheet_version",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    scoresheet_id: Mapped[int] = mapped_column(
        ForeignKey("scoresheets.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    version: Mapped[int] = mapped_column(Integer, nullable=False)

    schema: Mapped[dict] = mapped_column(JSON, nullable=False)

    format_version: Mapped[int] = mapped_column(Integer, nullable=False)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(),
    )

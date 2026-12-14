# App Store listing helper for the captioned store screenshots (docs/marketing/custom-product-pages.md).
# Plain Ruby on top of fastlane's spaceship, so it runs without a lane:
#
#   bundle exec ruby fastlane/store_listing.rb <command> [go]
#
# Commands (each prints what it would do and changes nothing unless the last argument is "go"):
#   default   On the editable app version: replace the 6.1-inch screenshots with <set>/default/01..06 and set
#             the keyword field from docs/marketing/custom-product-pages.md. Refuses when no version is editable.
#   pages     Create the three custom product pages (draft, never submitted) with their screenshots and promo text.
#
# Never submits anything for review. Keywords on custom pages and submission stay in App Store Connect.
# Screenshot set: STORE_SHOTS_DIR, default docs/screenshots/app-store-next (the committed, rights-safe set).
# Credentials: the same ~/.config/pluto/asc/shelfpick.env file the Fastfile uses.
require "spaceship"

ROOT = File.expand_path("..", __dir__)
SHOTS = File.expand_path(ENV.fetch("STORE_SHOTS_DIR", "docs/screenshots/app-store-next"), ROOT)
APP_ID = "com.plutonightlabs.shelfpick"
LOCALE = "en-GB"
DISPLAY_TYPE = "APP_IPHONE_61" # 1206x2622
KEYWORDS = "game night,game picker,play tracker,score tracker,scoresheet,stats,recap,decide,random,friends,shelf"
EDITABLE = %w[PREPARE_FOR_SUBMISSION DEVELOPER_REJECTED REJECTED METADATA_REJECTED].freeze
PAGES = {
  "Year in Review" => ["year-in-review", "Your 2026 at the table: plays, games, streaks and your most played. Turn your year into a recap card and share it."],
  "Group vote" => ["group-vote", "Make a shortlist and open a vote. Friends scan the code and vote on their own phones, with no app or account needed."],
  "Score tracker" => ["score-tracker", "Record who played, the scores and who won, with scoresheets for many games. No signal? Your play is saved and syncs later."]
}.freeze

def connect
  settings = {}
  File.readlines(File.expand_path("~/.config/pluto/asc/shelfpick.env"), chomp: true).each do |line|
    key, value = line.split("=", 2)
    settings[key.strip] = value.to_s.strip unless line.strip.empty? || line.start_with?("#")
  end
  Spaceship::ConnectAPI.token = Spaceship::ConnectAPI::Token.create(
    key_id: settings.fetch("ASC_KEY_ID"), issuer_id: settings.fetch("ASC_ISSUER_ID"),
    filepath: File.expand_path(settings.fetch("ASC_KEY_PATH"))
  )
  Spaceship::ConnectAPI::App.find(APP_ID)
end

def images(page_dir)
  files = Dir["#{SHOTS}/#{page_dir}/0[1-3]-*.png"].sort + Dir["#{SHOTS}/default/0[4-6]-*.png"].sort
  files = Dir["#{SHOTS}/default/0[1-6]-*.png"].sort if page_dir == "default"
  abort "Expected 6 images for #{page_dir} in #{SHOTS}, found #{files.size}" unless files.size == 6
  files
end

def upload(set_id, files)
  files.each do |file|
    shot = Spaceship::ConnectAPI::AppScreenshot.create(app_screenshot_set_id: set_id, path: file)
    puts "  uploaded #{File.basename(file)} #{shot.complete? ? 'complete' : 'processing'}"
  end
end

def default_page(app, apply)
  version = app.get_app_store_versions.find { |v| EDITABLE.include?(v.app_store_state) }
  abort "No editable app version. Create the next version in App Store Connect first." unless version
  puts "Editable version #{version.version_string} (#{version.app_store_state})"
  loc = version.get_app_store_version_localizations.find { |l| l.locale == LOCALE } || abort("No #{LOCALE} localization")
  puts "Keywords now: #{loc.keywords.inspect}\nKeywords new: #{KEYWORDS.inspect} (#{KEYWORDS.length} of 100 characters)"
  set = loc.get_app_screenshot_sets.find { |s| s.screenshot_display_type == DISPLAY_TYPE }
  puts "Screenshots now: #{set ? set.app_screenshots.map(&:file_name).join(', ') : 'none'}"
  files = images("default")
  puts "Screenshots new: #{files.map { |f| File.basename(f) }.join(', ')}"
  return puts("(dry run, pass go to apply)") unless apply
  loc.update(attributes: { keywords: KEYWORDS })
  set ||= Spaceship::ConnectAPI.post_app_screenshot_set(app_store_version_localization_id: loc.id,
                                                       attributes: { screenshotDisplayType: DISPLAY_TYPE }).to_models.first
  set.app_screenshots.each(&:delete!)
  upload(set.id, files)
end

def custom_pages(app, apply)
  client = Spaceship::ConnectAPI.client.tunes_request_client
  existing = client.get("v1/apps/#{app.id}/appCustomProductPages").body["data"].map { |d| d["attributes"]["name"] }
  puts "Existing custom pages: #{existing.inspect}"
  PAGES.each do |name, (dir, promo)|
    files = images(dir)
    puts "#{name}: #{files.size} images, promo #{promo.length} of 170 characters"
    next puts("  (dry run, pass go to apply)") unless apply
    next puts("  already exists, skipped") if existing.include?(name)
    body = { data: { type: "appCustomProductPages", attributes: { name: name },
                     relationships: { app: { data: { type: "apps", id: app.id } },
                                      appCustomProductPageVersions: { data: [{ type: "appCustomProductPageVersions", id: "${v}" }] } } },
             included: [
               { type: "appCustomProductPageVersions", id: "${v}", attributes: {},
                 relationships: { appCustomProductPageLocalizations: { data: [{ type: "appCustomProductPageLocalizations", id: "${l}" }] } } },
               { type: "appCustomProductPageLocalizations", id: "${l}", attributes: { locale: LOCALE, promotionalText: promo } }
             ] }
    page = client.post("v1/appCustomProductPages", body).body["data"]
    version = client.get("v1/appCustomProductPages/#{page['id']}/appCustomProductPageVersions").body["data"].first
    loc = client.get("v1/appCustomProductPageVersions/#{version['id']}/appCustomProductPageLocalizations").body["data"].first
    set = client.post("v1/appScreenshotSets", { data: { type: "appScreenshotSets", attributes: { screenshotDisplayType: DISPLAY_TYPE },
        relationships: { appCustomProductPageLocalization: { data: { type: "appCustomProductPageLocalizations", id: loc["id"] } } } } }).body["data"]
    puts "  created #{name}"
    upload(set["id"], files)
  end
end

command, flag = ARGV
abort "Usage: ruby fastlane/store_listing.rb default|pages [go]" unless %w[default pages].include?(command)
app = connect
apply = flag == "go"
command == "default" ? default_page(app, apply) : custom_pages(app, apply)

# Checks the app extensions inside an archived IPA (SP-TIMER-LIVE-01). Plain Ruby so it can be
# tested without fastlane: ruby fastlane/test/extensions_test.rb
#
# App Store Connect rejects an upload whose extension's version or build differs from the app's,
# and an extension must carry a child of the app's bundle ID. The play timer Live Activity is the
# only extension ShelfPick ships.
module Extensions
  EXPECTED = { "PlayTimerWidget.appex" => "PlayTimerWidget" }.freeze

  # app: the app's Info.plist as a hash. appexes: { "Name.appex" => its Info.plist as a hash }.
  # Returns the list of problems; empty means every expected extension is present and matches.
  def self.problems(app, appexes)
    problems = []
    missing = EXPECTED.keys - appexes.keys
    extra = appexes.keys - EXPECTED.keys
    problems << "missing extension #{missing.join(', ')}" unless missing.empty?
    problems << "unexpected extension #{extra.join(', ')}" unless extra.empty?
    EXPECTED.each do |name, suffix|
      info = appexes[name] or next
      wanted_id = "#{app['CFBundleIdentifier']}.#{suffix}"
      problems << "#{name} bundle id is #{info['CFBundleIdentifier']}, expected #{wanted_id}" unless info["CFBundleIdentifier"] == wanted_id
      %w[CFBundleShortVersionString CFBundleVersion].each do |key|
        problems << "#{name} #{key} is #{info[key]}, the app's is #{app[key]}" unless info[key] == app[key]
      end
    end
    problems
  end
end

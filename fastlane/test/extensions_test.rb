require "minitest/autorun"
require_relative "../extensions"

class ExtensionsTest < Minitest::Test
  APP = { "CFBundleIdentifier" => "com.plutonightlabs.shelfpick", "CFBundleShortVersionString" => "1.4", "CFBundleVersion" => "31" }.freeze

  def widget(overrides = {})
    { "CFBundleIdentifier" => "com.plutonightlabs.shelfpick.PlayTimerWidget",
      "CFBundleShortVersionString" => "1.4", "CFBundleVersion" => "31" }.merge(overrides)
  end

  def test_a_matching_extension_passes
    assert_empty Extensions.problems(APP, "PlayTimerWidget.appex" => widget)
  end

  def test_a_missing_or_unexpected_extension_fails
    assert_equal ["missing extension PlayTimerWidget.appex"], Extensions.problems(APP, {})
    extra = Extensions.problems(APP, "PlayTimerWidget.appex" => widget, "Other.appex" => widget)
    assert_equal ["unexpected extension Other.appex"], extra
  end

  def test_a_build_or_version_mismatch_fails
    problems = Extensions.problems(APP, "PlayTimerWidget.appex" => widget("CFBundleVersion" => "30", "CFBundleShortVersionString" => "1.3"))
    assert_equal 2, problems.size
    assert_match(/CFBundleShortVersionString is 1.3, the app's is 1.4/, problems[0])
    assert_match(/CFBundleVersion is 30, the app's is 31/, problems[1])
  end

  def test_the_prototype_bundle_id_fails
    problems = Extensions.problems(APP, "PlayTimerWidget.appex" => widget("CFBundleIdentifier" => "com.shelfpick.prototype.PlayTimerWidget"))
    assert_match(/expected com.plutonightlabs.shelfpick.PlayTimerWidget/, problems.first)
  end
end

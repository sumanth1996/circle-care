# Adds the UI tests to the Xcode project that "npx expo prebuild" makes. The project isn't kept in the repository, so this
# runs each time. xcodeproj comes with CocoaPods.
require 'xcodeproj'

app_dir = File.expand_path('..', __dir__)
project = Xcodeproj::Project.open(File.join(app_dir, 'ios/CircleCare.xcodeproj'))
app = project.targets.find { |t| t.name == 'CircleCare' } or abort 'The app target is missing'
tests = project.new_target(:ui_test_bundle, 'CircleCareUITests', :ios, '17.0', nil, :swift)
tests.add_file_references([project.main_group.new_reference(File.join(app_dir, 'ui-tests/CircleCareUITests.swift'))])
tests.add_dependency(app)
tests.build_configurations.each do |c|
  c.build_settings.merge!(
    'PRODUCT_NAME' => '$(TARGET_NAME)', 'PRODUCT_BUNDLE_IDENTIFIER' => 'com.sumanthbalijepalli.circlecare.uitests',
    'TEST_TARGET_NAME' => 'CircleCare', 'GENERATE_INFOPLIST_FILE' => 'YES', 'SWIFT_VERSION' => '5.0', 'TARGETED_DEVICE_FAMILY' => '1'
  )
end
project.save

path = File.join(Xcodeproj::XCScheme.shared_data_dir(project.path), 'CircleCare.xcscheme')
scheme = Xcodeproj::XCScheme.new(path)
# Only our own tests: the template's scheme may name a test target the project doesn't have.
scheme.test_action.testables = []
scheme.add_test_target(tests)
scheme.test_action.build_configuration = 'Release'
scheme.save!

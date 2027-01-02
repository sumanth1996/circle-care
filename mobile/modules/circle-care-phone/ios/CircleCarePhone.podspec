Pod::Spec.new do |s|
  s.name           = 'CircleCarePhone'
  s.version        = '0.1.0'
  s.summary        = 'Two small things only Apple code can do for the Circle Care app.'
  s.description    = 'The logo cover in the app switcher, and asking for the phone passcode on its own.'
  s.license        = { type: 'UNLICENSED' }
  s.author         = 'Circle Care'
  s.homepage       = 'https://circlecare.sumanthbalijepalli.com'
  s.platforms      = { ios: '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/sumanth1996/circle-care.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end

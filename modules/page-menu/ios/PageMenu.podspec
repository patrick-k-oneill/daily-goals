Pod::Spec.new do |s|
  s.name           = 'PageMenu'
  s.version        = '1.0.0'
  s.summary        = 'New Goal, Go to Today and the page turns in the menu bar for Daily Goals'
  s.description    = 'Adds New Goal to the File menu and Go to Today, Previous Day and Next Day to the View menu, with their keyboard shortcuts, on an iPad and on a Mac.'
  s.author         = ''
  s.homepage       = 'https://github.com/patrick-k-oneill/daily-goals'
  s.platforms      = {
    :ios => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end

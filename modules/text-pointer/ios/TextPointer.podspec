Pod::Spec.new do |s|
  s.name           = 'TextPointer'
  s.version        = '1.0.0'
  s.summary        = 'The text pointer over the goal titles of Daily Goals'
  s.description    = 'Shows the text pointer over a title that a click turns into a text field, on the Mac and on an iPad with a pointer.'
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

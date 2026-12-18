Pod::Spec.new do |s|
  s.name           = 'HangingIndent'
  s.version        = '1.0.0'
  s.summary        = 'Hanging indents for the bulleted text of Daily Goals'
  s.description    = 'Draws the wrapped lines of a bulleted paragraph in line with its first, without changing the text a text view holds.'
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

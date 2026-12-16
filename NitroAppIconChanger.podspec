require "json"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))

Pod::Spec.new do |s|
  s.name         = "NitroAppIconChanger"
  s.version      = package["version"]
  s.summary      = package["description"]
  s.homepage     = package["homepage"]
  s.license      = package["license"]
  s.authors      = package["author"]

  s.platforms    = { :ios => "15.1" }
  s.source       = { :git => "https://github.com/Fluxlabs-tech/react-native-nitro-app-icon-changer.git", :tag => "#{s.version}" }

  s.source_files = [
    "ios/**/*.{swift,h,hpp,m,mm,c,cpp}",
  ]

  s.pod_target_xcconfig = {
    "DEFINES_MODULE" => "YES",
    "SWIFT_VERSION" => "5.0",
  }

  # React Native's own libraries, so that the pod also links when it is built
  # as a dynamic framework.
  s.dependency "React-jsi"
  s.dependency "React-callinvoker"
  install_modules_dependencies(s)

  load "nitrogen/generated/ios/NitroAppIconChanger+autolinking.rb"
  add_nitrogen_files(s)
end

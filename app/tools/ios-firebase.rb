# SPDX-License-Identifier: AGPL-3.0-only
# © 2026 thalixcrypt
# GoogleService-Info.plist als Ressource + Entitlements ins Xcode-Projekt (20.10.). Mehrfach ausführbar.
require 'xcodeproj'
proj = Xcodeproj::Project.open(File.expand_path('../ios/cipher.xcodeproj', __dir__))
target = proj.targets.find { |t| t.name == 'cipher' }
main = proj.main_group.find_subpath('cipher', false)
['GoogleService-Info.plist', 'cipher.entitlements'].each do |f|
  ref = main.files.find { |r| r.path == f || r.path == "cipher/#{f}" } || main.new_reference(main.path ? f : "cipher/#{f}")
  if f.end_with?('.plist')
    target.resources_build_phase.add_file_reference(ref, true) unless target.resources_build_phase.files_references.include?(ref)
  end
end
target.build_configurations.each { |c| c.build_settings['CODE_SIGN_ENTITLEMENTS'] = 'cipher/cipher.entitlements' }
proj.save
puts 'ok'

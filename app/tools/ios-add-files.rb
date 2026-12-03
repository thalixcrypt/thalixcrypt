# SPDX-License-Identifier: AGPL-3.0-only
# © 2026 thalixcrypt
# Neue Dateien aus ios/cipher/Native ins Xcode-Projekt aufnehmen (iPhone, 19.10.). Läuft mehrfach ohne Doppelte.
#   ruby tools/ios-add-files.rb
require 'xcodeproj'
proj = Xcodeproj::Project.open(File.expand_path('../ios/cipher.xcodeproj', __dir__))
target = proj.targets.find { |t| t.name == 'cipher' }
main = proj.main_group.find_subpath('cipher', false)
group = main.find_subpath('Native', true)
group.set_source_tree('<group>')
group.set_path(main.path ? 'Native' : 'cipher/Native')
dir = File.expand_path('../ios/cipher/Native', __dir__)
Dir.children(dir).sort.each do |f|
  next unless f =~ /\.(swift|m|h)$/
  ref = group.files.find { |r| r.path == f } || group.new_reference(f)
  next if f.end_with?('.h')
  target.source_build_phase.add_file_reference(ref, true) unless target.source_build_phase.files_references.include?(ref)
end
target.build_configurations.each do |c|
  c.build_settings['SWIFT_OBJC_BRIDGING_HEADER'] = 'cipher/Native/cipher-Bridging-Header.h'
end
proj.save
puts 'ok'

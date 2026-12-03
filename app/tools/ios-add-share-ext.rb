# SPDX-License-Identifier: AGPL-3.0-only
# © 2026 thalixcrypt
# Share-Erweiterung „ShareExt“ ins Xcode-Projekt aufnehmen (0.81, 23.10.). Läuft mehrfach ohne Doppelte.
#   LANG=en_US.UTF-8 ruby -e 'gem "xcodeproj","1.25.1"; load "tools/ios-add-share-ext.rb"'
require 'xcodeproj'
proj = Xcodeproj::Project.open(File.expand_path('../ios/cipher.xcodeproj', __dir__))
app = proj.targets.find { |t| t.name == 'cipher' }
ext = proj.targets.find { |t| t.name == 'ShareExt' }
unless ext
  ext = proj.new_target(:app_extension, 'ShareExt', :ios, '15.1', nil, :swift)
  group = proj.main_group.find_subpath('ShareExt', true)
  group.set_source_tree('<group>')
  group.set_path('ShareExt')
  src = group.new_reference('ShareViewController.swift')
  group.new_reference('Info.plist')
  group.new_reference('ShareExt.entitlements')
  ext.source_build_phase.add_file_reference(src, true)
  # in die App einbetten
  embed = app.copy_files_build_phases.find { |p| p.name == 'Embed Foundation Extensions' } ||
          app.new_copy_files_build_phase('Embed Foundation Extensions')
  embed.dst_subfolder_spec = '13' # PlugIns
  bf = embed.add_file_reference(ext.product_reference, true)
  bf.settings = {'ATTRIBUTES' => ['RemoveHeadersOnCopy']}
  app.add_dependency(ext)
end
app_cfg = app.build_configurations.first.build_settings
ext.build_configurations.each do |c|
  s = c.build_settings
  s['PRODUCT_BUNDLE_IDENTIFIER'] = 'de.thalixcrypt.app.share'
  s['PRODUCT_NAME'] = 'ShareExt'
  s['INFOPLIST_FILE'] = 'ShareExt/Info.plist'
  s['CODE_SIGN_ENTITLEMENTS'] = 'ShareExt/ShareExt.entitlements'
  s['IPHONEOS_DEPLOYMENT_TARGET'] = '15.1'
  s['SWIFT_VERSION'] = '5.0'
  s['TARGETED_DEVICE_FAMILY'] = '1,2'
  s['DEVELOPMENT_TEAM'] = app_cfg['DEVELOPMENT_TEAM'] || 'QGZDW6BT8L'
  s['CODE_SIGN_STYLE'] = 'Automatic'
  s['SKIP_INSTALL'] = 'YES'
  s['APPLICATION_EXTENSION_API_ONLY'] = 'YES'
  s['MARKETING_VERSION'] = app_cfg['MARKETING_VERSION']
  s['CURRENT_PROJECT_VERSION'] = app_cfg['CURRENT_PROJECT_VERSION']
  s['GENERATE_INFOPLIST_FILE'] = 'NO'
  s['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks']
end
proj.save
puts 'ok'

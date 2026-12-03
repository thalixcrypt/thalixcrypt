#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
# © 2026 thalixcrypt
# CocoaPods mit der alten System-Ruby 2.6 des Macs (ohne Admin-Rechte, Gems in ~/.gem): feste, passende Versionen.
# Aufruf statt „pod“: tools/pod.sh install (im Ordner ios/)
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
exec ruby -e 'gem "concurrent-ruby", "1.3.3"; gem "activesupport", "6.1.7.10"; gem "xcodeproj", "1.25.1"; load Gem.bin_path("cocoapods", "pod", "1.15.2")' -- "$@"

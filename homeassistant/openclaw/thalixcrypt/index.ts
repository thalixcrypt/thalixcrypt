// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import { defineChannelPluginEntry } from "openclaw/plugin-sdk/channel-core";
import { thalixcryptPlugin } from "./src/channel.js";

export default defineChannelPluginEntry({
  id: "thalixcrypt",
  name: "thalixcrypt",
  description: "thalixcrypt channel plugin (end-to-end encrypted)",
  plugin: thalixcryptPlugin,
});

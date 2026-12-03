// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import { defineSetupPluginEntry } from "openclaw/plugin-sdk/channel-core";
import { thalixcryptPlugin } from "./src/channel.js";

export default defineSetupPluginEntry(thalixcryptPlugin);

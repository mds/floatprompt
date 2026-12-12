// The agent test's page script: FloatPrompt's ES module build with UI SDK's agent bridge and pattern checks, bundled
// together so they share one copy of UI SDK's core, as a real page would.

import { createAgent } from "@ui-sdk/web/agent"
import { checkPattern } from "@ui-sdk/core/testing"
import * as FloatPrompt from "../../dist/panel.js"

Object.assign(window, { FloatPrompt, createAgent, checkPattern, ready: true })

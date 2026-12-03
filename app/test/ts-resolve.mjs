// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Hilfe für die Mac-Tests: App-Dateien importieren sich ohne Endung ("./b64"), Node braucht ".ts".
// Aufruf: node --import ./test/ts-resolve.mjs test/session.test.mjs
import {register} from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  try { return await next(spec, ctx); }
  catch (e) {
    if ((spec.startsWith('./') || spec.startsWith('../')) && !/\\.[mc]?[jt]s$/.test(spec)) {
      return next(spec + '.ts', ctx);
    }
    throw e;
  }
}`));

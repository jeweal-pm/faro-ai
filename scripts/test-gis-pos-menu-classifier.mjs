#!/usr/bin/env node

import assert from 'node:assert/strict';
import { classify } from './test-gis-pos-menu-catalog.mjs';
import { classifyAnswerKind } from './test-gis-faro-local.mjs';

const blocked = classify(`Prompt: custom orders
Requests:
  http://localhost:3009/api/v1/App/applicationkey/faroai-chat=204 body not captured
  http://localhost:3009/api/v1/App/applicationkey/faroai-chat=200 {"answerKind":"tool-approval-error","errorCode":null,"posMenuTotal":null}
Table rows: none; cards: 0; empty state: false; alert shown: false`, 'custom orders');
assert.equal(blocked.status, 'Tool approval error');
assert.equal(blocked.count, null);
assert.match(blocked.evidence, /HTTP 200/);

const empty = classify(`Prompt: refunds today
Requests:
  http://localhost:3009/api/v1/App/applicationkey/faroai-chat=200 {"posMenuResultPresent":true,"posMenuTotal":0,"posMenuRowCount":0,"answerKind":"no-records"}
Table rows: 0; cards: 0; empty state: true; alert shown: false`, 'refunds today');
assert.equal(empty.status, 'No matching records');
assert.equal(empty.count, 0);

const found = classify(`Prompt: custom orders
Requests:
  http://localhost:3009/api/v1/App/applicationkey/faroai-chat=200 {"posMenuResultPresent":true,"posMenuTotal":4,"posMenuRowCount":4,"answerKind":"answer-present"}
Table rows: 4; cards: 0; empty state: false; alert shown: false`, 'custom orders');
assert.equal(found.status, 'Found records');
assert.equal(found.count, 4);

const productTotal = classify(`Prompt: diamond ring
Requests:
  http://localhost:3009/api/v1/App/applicationkey/faroai-chat=200 {"searchKeys":["resultCount","filters"],"productCount":10,"productTotal":12,"answerKind":"answer-present"}
Table rows: none; cards: 8; empty state: false; alert shown: false`, 'diamond ring');
assert.equal(productTotal.status, 'Found records');
assert.equal(productTotal.count, 12);

assert.equal(classifyAnswerKind("FaroAI could not retrieve GIS POS records. Check this user's View permission and the tenant's MCP tool approval, then try again."), 'service-error');
assert.equal(classifyAnswerKind('Your GIS role does not have View permission for this module.'), 'permission-error');
assert.equal(classifyAnswerKind('Your GIS user does not have View permission for Custom; GIS returned no records.'), 'permission-error');
assert.equal(classifyAnswerKind('The Custom lookup is not enabled yet. Approve the GIS MCP tool.'), 'tool-approval-error');

const denied = classify(`Prompt: custom orders
Requests:
  http://localhost:3009/api/v1/App/applicationkey/faroai-chat=200 {"posMenuErrorCode":"gis_module_view_required","posMenuTotal":0,"answerKind":"permission-error"}
Table rows: none; cards: 0; empty state: false; alert shown: false`, 'custom orders');
assert.equal(denied.status, 'Permission error');
assert.equal(denied.count, null);

const unsupported = classify(`Prompt: exchange items
Requests:
  http://localhost:3009/api/v1/App/applicationkey/faroai-chat=200 {"exchangeErrorCode":"unsupported_filter","exchangeTotal":0,"answerKind":"service-error"}
Table rows: none; cards: 0; empty state: false; alert shown: false`, 'exchange items');
assert.equal(unsupported.status, 'Unsupported filter/detail');
assert.equal(unsupported.count, null);

const authorizationUnavailable = classify(`Prompt: custom orders
Requests:
  http://localhost:3009/api/v1/App/applicationkey/faroai-chat=200 {"posMenuErrorCode":"gis_module_authorization_unavailable","answerKind":"service-error"}
Table rows: none; cards: 0; empty state: false; alert shown: false`, 'custom orders');
assert.equal(authorizationUnavailable.status, 'GIS/API error');
assert.equal(authorizationUnavailable.count, null);

console.log('POS menu report classifier: 12 cases passed.');

# API test results

448 tests, 429 passed, 19 failed.

## Failures

| Endpoint | Method | Test | Expected | Actual | Result |
|---|---|---|---|---|---|
| /api/admin/login | POST | password wrapped in an array (wrong type) | 400 or 401 | 200 {"ok":true} | **FAIL** |
| /api/admin/login | POST | 12 wrong tries, new X-Forwarded-For each time | 429 after 5 | 401 401 401 401 401 401 401 401 401 401 401 401 | **FAIL** |
| /api/admin/login | POST | 8 tries, forged first hop + same real hop | 429 after 5 | 401 401 401 401 401 401 401 401 | **FAIL** |
| /api/run/start | POST | 4 starts, one IP, cookie dropped each time | only the first counted | counted: true true true true | **FAIL** |
| /api/answers | GET | prompt is blank space | 400 | 403 list_locked | **FAIL** |
| /api/answers | GET | finish once, read lists, clear cookies, play again | 2nd run not counted | list 200; 2nd run counted:true | **FAIL** |
| /api/admin/stats/run | GET | id=constructor | 404 | 500 server_error | **FAIL** |
| /api/admin/prompts/{id} | PATCH | impossible date 2026-02-31 | 400 bad_date | 200 {"ok":true} | **FAIL** |
| /api/admin/prompts/{id} | PATCH | asOf is an array | 400 | 200 {"ok":true} | **FAIL** |
| /api/admin/prompts/{id} | PATCH | sourceNote is a number | 400 | 200 {"ok":true} | **FAIL** |
| /api/admin/prompts/{id} | PATCH | fillers is a string | 400 | 200 {"ok":true} | **FAIL** |
| /api/admin/prompts/{id}/answers | POST | name is an object | 400 | 200 {"ok":true,"answerId":"objectobject"} | **FAIL** |
| /api/admin/prompts/{id}/answers | POST | name is 500 characters (players can type 80) | 400 | 200 {"ok":true,"answerId":"longlonglonglonglonglonglonglonglonglong"} | **FAIL** |
| /api/admin/prompts/{id}/aliases | POST | alias is a number | 400 | 500 server_error | **FAIL** |
| /api/admin/prompts/{id}/answers/{answerId} | PATCH | name is null | 400 | 200 {"ok":true} | **FAIL** |
| /api/admin/prompts/{id}/answers/{answerId} | PATCH | category is null | 400 | 200 {"ok":true} | **FAIL** |
| /api/admin/prompts/{id}/answers/{answerId} | PATCH | aliases hold objects | 400 | 409 alias_belongs_to:[object Object] | **FAIL** |
| /api/admin/schedule/next | PUT | PUT on .../schedule/next (no such route) | 404 or 405, publishes nothing | 200 {"ok":true,"daily":{"date":"dive-2","puzzleNumber":2,"promptIds":["nameastreetinwestwo | **FAIL** |
| /api/admin/logout | GET | old cookie replayed after logout | 401 | 200 {"configured":true} | **FAIL** |

## All tests

| Endpoint | Method | Test | Expected | Actual | Result |
|---|---|---|---|---|---|
| /api/admin/login | POST | correct password | 200 + HttpOnly SameSite=Strict cookie | 200 {"ok":true} | PASS |
| /api/admin/login | POST | wrong password | 401 wrong_password | 401 wrong_password | PASS |
| /api/admin/login | POST | no body | 400 | 400 bad_body | PASS |
| /api/admin/login | POST | body is not JSON | 400 | 400 bad_body | PASS |
| /api/admin/login | POST | empty object | 400 or 401 | 401 wrong_password | PASS |
| /api/admin/login | POST | password is a number | 400 or 401 | 401 wrong_password | PASS |
| /api/admin/login | POST | password wrapped in an array (wrong type) | 400 or 401 | 200 {"ok":true} | **FAIL** |
| /api/admin/login | POST | 6 wrong tries in a minute, one IP | 401 x5 then 429 | 401 401 401 401 401 429 | PASS |
| /api/admin/login | POST | right password while blocked | 429 | 429 rate_limited | PASS |
| /api/admin/login | POST | 12 wrong tries, new X-Forwarded-For each time | 429 after 5 | 401 401 401 401 401 401 401 401 401 401 401 401 | **FAIL** |
| /api/admin/login | POST | 8 tries, forged first hop + same real hop | 429 after 5 | 401 401 401 401 401 401 401 401 | **FAIL** |
| /api/admin/session | GET | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/session | GET | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/session | GET | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/session | GET | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts | GET | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts | GET | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts | GET | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts | GET | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/review | GET | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/review | GET | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/review | GET | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/review | GET | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/reports | GET | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/reports | GET | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/reports | GET | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/reports | GET | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule | GET | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule | GET | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule | GET | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule | GET | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats | GET | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats | GET | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats | GET | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats | GET | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/summary | GET | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/summary | GET | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/summary | GET | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/summary | GET | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/answers | GET | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/answers | GET | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/answers | GET | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/answers | GET | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/runs | GET | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/runs | GET | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/runs | GET | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/runs | GET | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/run | GET | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/run | GET | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/run | GET | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/run | GET | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/player | GET | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/player | GET | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/player | GET | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/player | GET | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/export | GET | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/export | GET | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/export | GET | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/stats/export | GET | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/order | POST | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/order | POST | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/order | POST | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/order | POST | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule/next | POST | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule/next | POST | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule/next | POST | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule/next | POST | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule/publish | POST | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule/publish | POST | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule/publish | POST | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule/publish | POST | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/check | POST | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/check | POST | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/check | POST | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/check | POST | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/aliases | POST | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/aliases | POST | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/aliases | POST | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/aliases | POST | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/answers | POST | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/answers | POST | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/answers | POST | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/answers | POST | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/review | POST | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/review | POST | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/review | POST | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/review | POST | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/reports | POST | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/reports | POST | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/reports | POST | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/reports | POST | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/import | POST | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/import | POST | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/import | POST | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/import | POST | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule/next | PATCH | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule/next | PATCH | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule/next | PATCH | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule/next | PATCH | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x | PATCH | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x | PATCH | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x | PATCH | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x | PATCH | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/answers/y | PATCH | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/answers/y | PATCH | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/answers/y | PATCH | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/answers/y | PATCH | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule | PUT | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule | PUT | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule | PUT | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule | PUT | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/guesses | PUT | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/guesses | PUT | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/guesses | PUT | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/guesses | PUT | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule/next | DELETE | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule/next | DELETE | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule/next | DELETE | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/schedule/next | DELETE | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/answers/y | DELETE | no cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/answers/y | DELETE | forged cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/answers/y | DELETE | garbage cookie | 401 | 401 unauthorized | PASS |
| /api/admin/prompts/x/answers/y | DELETE | expired but signed cookie | 401 | 401 unauthorized | PASS |
| /api/daily/today | GET | no dive yet | 200 published:false | 200 {"date":null,"published":false,"version":1,"puzzleNumber":null,"previous":null,"nextAt | PASS |
| /api/run/start | POST | no dive yet | 404 no_dive | 404 no_dive | PASS |
| /api/stats/public | GET | no dive yet | 200 zeros | 200 {"total":0,"dive":0} | PASS |
| /api/stats/me | GET | no dive yet | 200 | 200 {"dives":0,"average":null} | PASS |
| /api/admin/stats/summary | GET | no dive yet | 404 no_dive | 404 no_dive | PASS |
| /api/admin/session | GET | valid | 200 configured | 200 {"configured":true} | PASS |
| /api/admin/prompts | GET | valid | 200 list | 200 {"normalMin":17,"prompts":[{"id":"big-ten","text":"A Big Ten school other than UCLA"," | PASS |
| /api/admin/schedule | GET | valid | 200 | 200 {"published":[],"scheduled":null,"approved":[{"id":"big-ten","text":"A Big Ten school  | PASS |
| /api/admin/schedule | PUT | empty object | 400 | 400 bad_body | PASS |
| /api/admin/schedule | PUT | number is a string | 400 | 400 bad_body | PASS |
| /api/admin/schedule | PUT | only 3 prompts | 400 wrong_dive_size | 400 wrong_dive_size | PASS |
| /api/admin/schedule | PUT | unknown prompt id | 400 not_approved | 400 not_approved:nope | PASS |
| /api/admin/schedule | PUT | wrong dive number | 409 dive_changed | 409 dive_changed | PASS |
| /api/admin/schedule | PUT | replace with no dive | 404 | 404 not_published | PASS |
| /api/admin/schedule | PUT | publish dive 1 | 200 | 200 {"ok":true,"daily":{"date":"dive-1","puzzleNumber":1,"promptIds":["big-ten","nameaboba | PASS |
| /api/daily/today | GET | with a dive | 200 puzzleNumber 1, no prompt ids | 200 {"date":"dive-1","published":true,"version":1,"puzzleNumber":1,"previous":null,"nextAt | PASS |
| /api/daily/{date}/reveal | GET | current dive | 403 not_available_yet | 403 not_available_yet | PASS |
| /api/daily/{date}/reveal | GET | unknown dive | 404 | 404 no_such_dive | PASS |
| /api/daily/{date}/reveal | GET | junk id | 404 | 404 no_such_dive | PASS |
| /api/run/start | POST | new player | 200 counted, runId, token, HttpOnly cookie | 200 {"runId":"MCAp7qhSptCn6J5m","token":"S9ZmtJ9tHbFIwz2F9CE2jgjoIVCWb87QDkVVh_AxyxU","dat | PASS |
| /api/run/start | POST | same cookie again | 200 counted:false | 200 {"runId":"dGjDYRTBg84qX_hJ","token":"zKQRUx_XoM9YSdj_zp4jIqrntEgebqPyLgVLbcKeL1U","dat | PASS |
| /api/run/start | POST | malformed player cookie | 200 new id issued | 200 {"runId":"6zKNuSo5YWIyExvW","token":"UPtla_04tyQ71PgAWjF1fuJ5P2exaTkZGcgUJ4s-0fY","dat | PASS |
| /api/run/start | POST | junk body is ignored | 200 | 200 {"runId":"mDpNzJ1OFQrt-n-j","token":"w3nzNmapqxu5BAeZouY3D4hbG-m7iYQNiLlJ-8zOwxk","dat | PASS |
| /api/run/start | POST | 11 starts in a minute, one IP | 200 x10 then 429 | 200 200 200 200 200 200 200 200 200 200 429 | PASS |
| /api/run/start | POST | 4 starts, one IP, cookie dropped each time | only the first counted | counted: true true true true | **FAIL** |
| /api/run/{runId} | GET | no token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId} | GET | another run's token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId} | GET | unknown run id | 401 or 404 | 404 run_not_found | PASS |
| /api/run/{runId}/prompt/{i} | GET | no token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/prompt/{i} | GET | another run's token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/prompt/{i} | GET | unknown run id | 401 or 404 | 404 run_not_found | PASS |
| /api/run/{runId}/answer | POST | no token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/answer | POST | another run's token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/answer | POST | unknown run id | 401 or 404 | 404 run_not_found | PASS |
| /api/run/{runId}/finish | POST | no token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/finish | POST | another run's token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/finish | POST | unknown run id | 401 or 404 | 404 run_not_found | PASS |
| /api/run/{runId}/quit | POST | no token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/quit | POST | another run's token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/quit | POST | unknown run id | 401 or 404 | 404 run_not_found | PASS |
| /api/run/{runId}/details | GET | no token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/details | GET | another run's token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/details | GET | unknown run id | 401 or 404 | 404 run_not_found | PASS |
| /api/run/{runId}/rank | GET | no token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/rank | GET | another run's token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/rank | GET | unknown run id | 401 or 404 | 404 run_not_found | PASS |
| /api/run/{runId}/rating | GET | no token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/rating | GET | another run's token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/rating | GET | unknown run id | 401 or 404 | 404 run_not_found | PASS |
| /api/run/{runId}/rating | POST | no token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/rating | POST | another run's token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/rating | POST | unknown run id | 401 or 404 | 404 run_not_found | PASS |
| /api/run/{runId}/report | GET | no token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/report | GET | another run's token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/report | GET | unknown run id | 401 or 404 | 404 run_not_found | PASS |
| /api/run/{runId}/report | POST | no token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/report | POST | another run's token | 401 bad_token | 401 bad_token | PASS |
| /api/run/{runId}/report | POST | unknown run id | 401 or 404 | 404 run_not_found | PASS |
| /api/run/{runId} | GET | valid, not started | 200 nextIndex 0 | 200 {"runId":"iOhZwRu_wVNizF6L","date":"dive-1","puzzleNumber":1,"counted":true,"finished" | PASS |
| /api/run/{runId}/answer | POST | before the prompt is opened | 409 prompt_not_started | 409 prompt_not_started | PASS |
| /api/run/{runId}/finish | POST | too early | 409 run_not_complete | 409 run_not_complete | PASS |
| /api/run/{runId}/details | GET | unfinished run | 409 | 409 run_not_finished | PASS |
| /api/run/{runId}/rank | GET | unfinished run | 200 betterThan null | 200 {"betterThan":null} | PASS |
| /api/run/{runId}/rating | GET | unfinished run | 409 | 409 run_not_finished | PASS |
| /api/run/{runId}/rating | POST | unfinished run | 409 | 409 run_not_finished | PASS |
| /api/run/{runId}/report | GET | unfinished run | 409 | 409 run_not_finished | PASS |
| /api/run/{runId}/report | POST | unfinished run | 409 | 409 run_not_finished | PASS |
| /api/run/{runId}/prompt/{i} | GET | index past the end | 400 bad_index | 400 bad_index | PASS |
| /api/run/{runId}/prompt/{i} | GET | index negative | 400 bad_index | 400 bad_index | PASS |
| /api/run/{runId}/prompt/{i} | GET | index not a number | 400 bad_index | 400 bad_index | PASS |
| /api/run/{runId}/prompt/{i} | GET | index not whole | 400 bad_index | 400 bad_index | PASS |
| /api/run/{runId}/prompt/{i} | GET | skipping ahead | 409 previous_prompt_open | 409 previous_prompt_open | PASS |
| /api/run/{runId}/prompt/{i} | GET | valid | 200 text + deadline, no answers | 200 {"index":0,"promptCount":7,"text":"A Big Ten school other than UCLA","category":"Athle | PASS |
| /api/run/{runId}/answer | POST | no body | 400 bad_body | 400 bad_body | PASS |
| /api/run/{runId}/answer | POST | body is not JSON | 400 | 400 bad_body | PASS |
| /api/run/{runId}/answer | POST | index is a string | 400 | 400 bad_body | PASS |
| /api/run/{runId}/answer | POST | text is a number | 400 | 400 bad_body | PASS |
| /api/run/{runId}/answer | POST | index out of range | 400 bad_index | 400 bad_index | PASS |
| /api/run/{runId}/answer | POST | empty text | 200 valid:false | 200 {"valid":false,"reason":"too_short","done":false} | PASS |
| /api/run/{runId}/answer | POST | 20,000 characters | 200 valid:false (cut to 80) | 200 {"valid":false,"reason":"no_match","done":false} | PASS |
| /api/run/{runId}/answer | POST | wrong answer | 200 valid:false, stays open | 200 {"valid":false,"reason":"no_match","done":false} | PASS |
| /api/run/{runId}/answer | POST | correct answer | 200 valid:true with points | 200 {"valid":true,"answer":"USC","tier":"Common","points":10,"matchedBy":"exact","done":tr | PASS |
| /api/run/{runId}/answer | POST | answer the same prompt twice | 409 already_done | 409 already_done | PASS |
| /api/run/{runId}/finish | POST | valid | 200 total, 7 slots, share | 200 {"runId":"iOhZwRu_wVNizF6L","date":"dive-1","puzzleNumber":1,"version":1,"counted":tru | PASS |
| /api/run/{runId}/finish | POST | called twice | 200 same result | 200 {"runId":"iOhZwRu_wVNizF6L","date":"dive-1","puzzleNumber":1,"version":1,"counted":tru | PASS |
| /api/run/{runId} | GET | finished run | 200 finished:true | 200 {"runId":"iOhZwRu_wVNizF6L","date":"dive-1","puzzleNumber":1,"counted":true,"finished" | PASS |
| /api/run/{runId}/details | GET | finished run | 200 | 200 {"slots":[{"promptId":"big-ten","typed":null,"percent":null},{"promptId":"nameabobaorc | PASS |
| /api/run/{runId}/rank | GET | finished, under 10 runs | 200 betterThan null | 200 {"betterThan":null} | PASS |
| /api/run/{runId}/answer | POST | after finishing | 409 run_finished | 409 run_finished | PASS |
| /api/run/{runId}/quit | POST | finished run | 200, stays finished | 200 {"ok":true} | PASS |
| /api/run/{runId}/rating | GET | valid | 200 open, no rating | 200 {"open":true,"rating":null} | PASS |
| /api/run/{runId}/rating | POST | valid | 200 | 200 {"rating":8} | PASS |
| /api/run/{runId}/rating | POST | no body | 400 | 400 bad_body | PASS |
| /api/run/{runId}/rating | POST | empty object | 400 | 400 bad_rating | PASS |
| /api/run/{runId}/rating | POST | rating 0 | 400 | 400 bad_rating | PASS |
| /api/run/{runId}/rating | POST | rating 11 | 400 | 400 bad_rating | PASS |
| /api/run/{runId}/rating | POST | rating 5.5 | 400 | 400 bad_rating | PASS |
| /api/run/{runId}/rating | POST | rating is a string | 400 | 400 bad_rating | PASS |
| /api/run/{runId}/rating | POST | comment is a number | 400 | 400 bad_body | PASS |
| /api/run/{runId}/rating | POST | comment 201 chars | 400 | 400 comment_too_long | PASS |
| /api/run/{runId}/report | GET | valid | 200 7 prompts, no answer lists | 200 {"prompts":[{"promptId":"big-ten","text":"A Big Ten school other than UCLA","typed":"q | PASS |
| /api/run/{runId}/report | POST | no body | 400 | 400 bad_body | PASS |
| /api/run/{runId}/report | POST | empty object | 400 | 400 prompt_not_in_run | PASS |
| /api/run/{runId}/report | POST | unknown prompt | 400 | 400 prompt_not_in_run | PASS |
| /api/run/{runId}/report | POST | bad type | 400 | 400 bad_type | PASS |
| /api/run/{runId}/report | POST | typed is a number | 400 | 400 bad_typed | PASS |
| /api/run/{runId}/report | POST | no suggestion | 400 | 400 missing_suggested | PASS |
| /api/run/{runId}/report | POST | note 201 chars | 400 | 400 note_too_long | PASS |
| /api/run/{runId}/report | POST | valid alias report | 200 | 200 {"ok":true} | PASS |
| /api/run/{runId}/report | POST | same prompt again | 409 already_reported | 409 already_reported | PASS |
| /api/run/{runId}/report | POST | valid new-answer report | 200 | 200 {"ok":true} | PASS |
| /api/run/{runId}/report | POST | a third report (to dismiss) | 200 | 200 {"ok":true} | PASS |
| /api/run/{runId}/report | POST | more than 10 a minute by one player | 429 | 429 429 429 429 429 429 429 429 429 429 429 429 | PASS |
| /api/run/{runId}/rating | POST | more than 30 a minute by one player | 429 | ...429 429 429 429 429 429 | PASS |
| /api/run/{runId}/quit | POST | valid | 200 | 200 {"ok":true} | PASS |
| /api/run/{runId}/quit | POST | twice | 200 | 200 {"ok":true} | PASS |
| /api/run/{runId}/prompt/{i} | GET | after quitting | 409 run_quit | 409 run_quit | PASS |
| /api/run/{runId}/answer | POST | after quitting | 409 run_quit | 409 run_quit | PASS |
| /api/run/{runId}/answer | POST | 31 answers in a minute, one IP | 429 on the 31st | ...200 200 200 429 | PASS |
| /api/run/{runId}/answer | POST | 8 different right answers at the same moment | 1 accepted, total = its points | 1 accepted, total 10, shown 10 | PASS |
| /api/answers | GET | no parameters | 400 | 400 bad_body | PASS |
| /api/answers | GET | unknown dive | 404 | 404 no_such_dive | PASS |
| /api/answers | GET | prompt not a number | 400 | 400 bad_index | PASS |
| /api/answers | GET | prompt out of range | 400 | 400 bad_index | PASS |
| /api/answers | GET | prompt is blank space | 400 | 403 list_locked | **FAIL** |
| /api/answers | GET | live dive, no cookie | 403 list_locked | 403 list_locked | PASS |
| /api/answers | GET | live dive, player who quit | 403 | 403 list_locked | PASS |
| /api/answers | GET | live dive, finished player | 200 answers | 200 {"puzzleNumber":1,"version":1,"completeSet":false,"found":1,"answers":[{"answer":"Mary | PASS |
| /api/answers | GET | finish once, read lists, clear cookies, play again | 2nd run not counted | list 200; 2nd run counted:true | **FAIL** |
| /api/stats/me | GET | finished player | 200 dives 1 | 200 {"dives":1,"average":null} | PASS |
| /api/stats/me | GET | no cookie | 200 dives 0, sets no cookie | 200 {"dives":0,"average":null} | PASS |
| /api/stats/me | GET | junk cookie | 200 dives 0 | 200 {"dives":0,"average":null} | PASS |
| /api/stats/public | GET | valid | 200 totals only | 200 {"total":28,"dive":28} | PASS |
| /api/admin/stats | GET | run totals | 200 | 200 {"total":28,"dive":28} | PASS |
| /api/admin/stats/summary | GET | valid | 200 tiles | 200 {"ratings":{"count":1,"average":8,"spread":[0,0,0,0,0,0,0,1,0,0],"comments":[{"player" | PASS |
| /api/admin/stats/summary | GET | unknown dive | 404 | 404 no_such_dive | PASS |
| /api/admin/stats/answers | GET | valid | 200 | 200 {"promptId":"big-ten","text":"A Big Ten school other than UCLA","category":"Athletics" | PASS |
| /api/admin/stats/answers | GET | no prompt | 404 | 404 prompt_not_found | PASS |
| /api/admin/stats/runs | GET | valid | 200 runs, no player ids | 200 {"dive":1,"currentVersion":1,"page":1,"pages":1,"total":28,"runs":[{"id":"ec1k-xw-Krbq | PASS |
| /api/admin/stats/runs | GET | page=abc | 200 page 1 | 200 {"dive":1,"currentVersion":1,"page":1,"pages":1,"total":28,"runs":[{"id":"ec1k-xw-Krbq | PASS |
| /api/admin/stats/runs | GET | search is junk | 200 empty | 200 {"dive":1,"currentVersion":1,"page":1,"pages":1,"total":0,"runs":[]} | PASS |
| /api/admin/stats/run | GET | valid | 200 | 200 {"id":"ec1k-xw-Krbqiqm_","player":"adefdd","dive":1,"version":1,"startedAt":1797788223 | PASS |
| /api/admin/stats/run | GET | no id | 404 | 404 run_not_found | PASS |
| /api/admin/stats/run | GET | id=constructor | 404 | 500 server_error | **FAIL** |
| /api/admin/stats/player | GET | valid | 200 | 200 {"player":"88e4ec","streak":1,"bestStreak":1,"bestScore":90,"runs":[{"id":"dGjDYRTBg84 | PASS |
| /api/admin/stats/player | GET | unknown run | 404 | 404 run_not_found | PASS |
| /api/admin/stats/export | GET | valid | 200 CSV, formulas defused | 200 dive,player id,prompt,typed,matched answer,tier,points,rating,comment "1","bbaa7a","A  | PASS |
| /api/admin/stats/export | GET | unknown dive | 404 | 404 no_such_dive | PASS |
| /api/admin/stats/nope | GET | unknown view | 404 | 404 not_found | PASS |
| /api/admin/nope | GET | unknown section | 404 | 404 not_found | PASS |
| /api/admin/reports | GET | valid | 200 3 open | 200 {"count":3,"groups":[{"promptId":"big-ten","promptText":"A Big Ten school other than U | PASS |
| /api/admin/reports | POST | no body | 400 | 400 bad_body | PASS |
| /api/admin/reports | POST | unknown report | 404 | 404 not_found | PASS |
| /api/admin/reports | POST | bad action | 400 bad_action | 400 bad_action | PASS |
| /api/admin/reports | POST | alias to unknown answer | 404 | 404 answer_not_found | PASS |
| /api/admin/reports | POST | new answer, no tier | 400 bad_tier | 400 bad_tier | PASS |
| /api/admin/reports | POST | accept as alias | 200 | 200 {"ok":true} | PASS |
| /api/admin/reports | POST | accept as new answer | 200 | 200 {"ok":true} | PASS |
| /api/admin/reports | POST | dismiss | 200 | 200 {"ok":true} | PASS |
| /api/admin/reports | POST | resolve twice | 409 already_resolved | 409 already_resolved | PASS |
| /api/admin/review | GET | valid | 200 open items | 200 {"dive":1,"dives":[{"number":1,"open":5}],"view":"open","counts":{"open":5,"filtered": | PASS |
| /api/admin/review | GET | other views | 200 | 200 {"dive":1,"dives":[{"number":1,"open":5}],"view":"filtered","counts":{"open":5,"filter | PASS |
| /api/admin/review | GET | unknown dive | 404 | 404 no_such_dive | PASS |
| /api/admin/review | POST | no body | 400 | 400 bad_body | PASS |
| /api/admin/review | POST | empty object | 400 bad_action | 400 bad_action | PASS |
| /api/admin/review | POST | dismiss with ids not an array | 400 | 400 bad_body | PASS |
| /api/admin/review | POST | alias, unknown item | 404 | 404 not_found | PASS |
| /api/admin/review | POST | alias, no answerId | 400 | 400 bad_body | PASS |
| /api/admin/review | POST | add as alias | 200 | 200 {"ok":true} | PASS |
| /api/admin/review | POST | add as new answer | 200 | 200 {"ok":true} | PASS |
| /api/admin/review | POST | dismiss | 200 | 200 {"ok":true} | PASS |
| /api/admin/review | POST | undo dismissal | 200 | 200 {"ok":true} | PASS |
| /api/admin/review | POST | dismiss everywhere | 200 | 200 {"ok":true} | PASS |
| /api/admin/review | POST | dismiss one-offs | 200 | 200 {"ok":true,"dismissed":1} | PASS |
| /api/admin/review | POST | dismiss one-offs, dive is a string | 400 or 404 | 404 no_such_dive | PASS |
| /api/admin/review | POST | undo with no key | 400 | 400 bad_body | PASS |
| /api/admin/review | POST | restore with no ids | 400 | 400 bad_body | PASS |
| /api/admin/review | POST | undo unknown key (idempotent) | 200 or 404 | 200 {"ok":true} | PASS |
| /api/admin/prompts/{id} | PATCH | unknown prompt | 404 | 404 prompt_not_found | PASS |
| /api/admin/prompts/{id} | PATCH | no body | 400 | 400 bad_body | PASS |
| /api/admin/prompts/{id} | PATCH | valid sourceNote | 200 | 200 {"ok":true} | PASS |
| /api/admin/prompts/{id} | PATCH | bad status | 400 | 400 bad_status | PASS |
| /api/admin/prompts/{id} | PATCH | completeSet is a string | 400 | 400 bad_body | PASS |
| /api/admin/prompts/{id} | PATCH | blank text | 400 | 400 empty_prompt_text | PASS |
| /api/admin/prompts/{id} | PATCH | duplicate text | 409 | 409 duplicate_prompt_text | PASS |
| /api/admin/prompts/{id} | PATCH | bad date | 400 bad_date | 400 bad_date | PASS |
| /api/admin/prompts/{id} | PATCH | impossible date 2026-02-31 | 400 bad_date | 200 {"ok":true} | **FAIL** |
| /api/admin/prompts/{id} | PATCH | asOf is an array | 400 | 200 {"ok":true} | **FAIL** |
| /api/admin/prompts/{id} | PATCH | sourceNote is a number | 400 | 200 {"ok":true} | **FAIL** |
| /api/admin/prompts/{id} | PATCH | fillers is a string | 400 | 200 {"ok":true} | **FAIL** |
| /api/admin/prompts/{id} | PATCH | unknown field only | 200 (ignored) or 400 | 200 {"ok":true} | PASS |
| /api/admin/prompts/{id} | PATCH | path with an extra segment | 404 | 404 not_found | PASS |
| /api/admin/prompts/{id}/answers | POST | unknown prompt | 404 | 404 prompt_not_found | PASS |
| /api/admin/prompts/{id}/answers | POST | empty object | 400 | 400 answer_too_short | PASS |
| /api/admin/prompts/{id}/answers | POST | bad tier | 400 bad_tier | 400 bad_tier | PASS |
| /api/admin/prompts/{id}/answers | POST | name is an object | 400 | 200 {"ok":true,"answerId":"objectobject"} | **FAIL** |
| /api/admin/prompts/{id}/answers | POST | name is 500 characters (players can type 80) | 400 | 200 {"ok":true,"answerId":"longlonglonglonglonglonglonglonglonglong"} | **FAIL** |
| /api/admin/prompts/{id}/answers | POST | valid | 200 answerId | 200 {"ok":true,"answerId":"probeansweralpha"} | PASS |
| /api/admin/prompts/{id}/answers | POST | same answer again | 409 | 409 already_matches:Probe Answer Alpha | PASS |
| /api/admin/prompts/{id}/aliases | POST | empty object | 400 | 400 bad_body | PASS |
| /api/admin/prompts/{id}/aliases | POST | alias is a number | 400 | 500 server_error | **FAIL** |
| /api/admin/prompts/{id}/aliases | POST | unknown answer | 404 | 404 answer_not_found | PASS |
| /api/admin/prompts/{id}/aliases | POST | too short | 400 | 400 alias_too_short | PASS |
| /api/admin/prompts/{id}/aliases | POST | belongs to another answer | 409 | 409 alias_belongs_to:Walking | PASS |
| /api/admin/prompts/{id}/aliases | POST | valid | 200 | 200 {"ok":true} | PASS |
| /api/admin/prompts/{id}/aliases | POST | same alias again | 409 | 409 alias_adds_nothing:Probe Answer Alpha | PASS |
| /api/admin/prompts/{id}/answers/{answerId} | PATCH | unknown answer | 404 | 404 answer_not_found | PASS |
| /api/admin/prompts/{id}/answers/{answerId} | PATCH | no body | 400 | 400 bad_body | PASS |
| /api/admin/prompts/{id}/answers/{answerId} | PATCH | valid tier | 200 | 200 {"ok":true} | PASS |
| /api/admin/prompts/{id}/answers/{answerId} | PATCH | bad tier | 400 | 400 bad_tier | PASS |
| /api/admin/prompts/{id}/answers/{answerId} | PATCH | name is null | 400 | 200 {"ok":true} | **FAIL** |
| /api/admin/prompts/{id}/answers/{answerId} | PATCH | category is null | 400 | 200 {"ok":true} | **FAIL** |
| /api/admin/prompts/{id}/answers/{answerId} | PATCH | aliases hold objects | 400 | 409 alias_belongs_to:[object Object] | **FAIL** |
| /api/admin/prompts/{id}/answers/{answerId} | DELETE | unknown answer | 404 | 404 answer_not_found | PASS |
| /api/admin/prompts/{id}/answers/{answerId} | DELETE | valid | 200 | 200 {"ok":true,"hidden":false} | PASS |
| /api/admin/prompts/{id}/answers/{answerId} | DELETE | answer on the live dive, unconfirmed | 409 delete_warning or 400 | 409 delete_warning | PASS |
| /api/admin/prompts/{id}/guesses | PUT | no body | 400 | 400 bad_body | PASS |
| /api/admin/prompts/{id}/guesses | PUT | text is a number | 400 | 400 bad_body | PASS |
| /api/admin/prompts/{id}/guesses | PUT | over 20,000 chars | 400 | 400 bad_body | PASS |
| /api/admin/prompts/{id}/guesses | PUT | bad line | 400 | 400 bad_guess_lines:1 | PASS |
| /api/admin/prompts/{id}/guesses | PUT | unknown prompt | 404 | 404 prompt_not_found | PASS |
| /api/admin/prompts/{id}/guesses | PUT | valid | 200 | 200 {"ok":true} | PASS |
| /api/admin/prompts/order | POST | no body | 400 | 400 bad_body | PASS |
| /api/admin/prompts/order | POST | missing ids | 400 | 400 need_every_prompt_once | PASS |
| /api/admin/prompts/order | POST | duplicate id | 400 | 400 need_every_prompt_once | PASS |
| /api/admin/prompts/order | POST | valid | 200 | 200 {"ok":true} | PASS |
| /api/admin/check | POST | no body | 400 | 400 bad_body | PASS |
| /api/admin/check | POST | 8 ids | 400 | 400 bad_body | PASS |
| /api/admin/check | POST | unknown id | 404 | 404 prompt_not_found | PASS |
| /api/admin/check | POST | valid | 200 reports | 200 {"reports":[{"promptId":"big-ten","text":"A Big Ten school other than UCLA","passed":1 | PASS |
| /api/admin/import | POST | no body | 400 | 400 bad_body | PASS |
| /api/admin/import | POST | text is a number | 400 | 400 missing_fields | PASS |
| /api/admin/import | POST | empty text | 200 preview listing problems | 200 {"text":"","category":"","note":"","links":[],"completeSet":false,"rows":[],"problems" | PASS |
| /api/admin/import | POST | preview | 200 rows, nothing saved | 200 {"text":"A probe import prompt","category":"Testing","note":"","links":[],"completeSet | PASS |
| /api/admin/import | POST | save with problems | 400 has_problems | 400 has_problems | PASS |
| /api/admin/import | POST | save | 200 draft | 200 {"ok":true,"id":"aprobeimportprompt","answers":2,"warnings":[]} | PASS |
| /api/admin/import | POST | save the same again | 400 | 400 has_problems | PASS |
| /api/admin/prompts/{id} | PATCH | approve with 2 answers | 400 too_few_answers | 400 too_few_answers | PASS |
| /api/admin/schedule/publish | POST | nothing scheduled | 409 not_scheduled | 409 not_scheduled | PASS |
| /api/admin/schedule/next | PATCH | nothing scheduled | 409 | 409 not_scheduled | PASS |
| /api/admin/schedule/next | DELETE | nothing scheduled | 409 | 409 not_scheduled | PASS |
| /api/admin/schedule/next | POST | no body | 400 | 400 bad_body | PASS |
| /api/admin/schedule/next | POST | time in the past | 400 | 400 time_in_past | PASS |
| /api/admin/schedule/next | POST | time is junk | 400 | 400 bad_time | PASS |
| /api/admin/schedule/next | POST | valid | 200 | 200 {"ok":true,"scheduled":{"puzzleNumber":2,"at":1811865600000,"promptIds":["nameastreeti | PASS |
| /api/admin/schedule/next | POST | a second one | 409 | 409 already_scheduled | PASS |
| /api/admin/prompts/{id} | PATCH | retire a prompt in the scheduled dive | 409 | 409 in_scheduled_dive | PASS |
| /api/admin/schedule/next | PATCH | valid new time | 200 | 200 {"ok":true} | PASS |
| /api/admin/schedule/next | PATCH | bad time | 400 | 400 bad_time | PASS |
| /api/admin/schedule/next | DELETE | valid cancel | 200 | 200 {"ok":true} | PASS |
| /api/admin/schedule/next | PUT | PUT on .../schedule/next (no such route) | 404 or 405, publishes nothing | 200 {"ok":true,"daily":{"date":"dive-2","puzzleNumber":2,"promptIds":["nameastreetinwestwo | **FAIL** |
| /api/admin/schedule/next | POST | schedule again | 200 | 200 {"ok":true,"scheduled":{"puzzleNumber":3,"at":1811865600000,"promptIds":["big-ten","na | PASS |
| /api/admin/schedule | PUT | publish by hand while one is scheduled | 409 already_scheduled | 409 already_scheduled | PASS |
| /api/admin/schedule/publish | POST | publish the scheduled dive now | 200 | 200 {"ok":true,"daily":{"date":"dive-3","puzzleNumber":3,"promptIds":["big-ten","nameaboba | PASS |
| /api/daily/{date}/reveal | GET | closed dive 1 | 200 7 prompts | 200 {"date":"dive-1","puzzleNumber":1,"version":1,"prompts":[{"text":"A Big Ten school oth | PASS |
| /api/answers | GET | closed dive not reused by the live one, anyone | 200 | 200 {"puzzleNumber":2,"version":1,"completeSet":false,"found":0,"answers":[{"answer":"Bain | PASS |
| /api/run/{runId}/rating | POST | after the next dive is out | 409 rating_closed | 409 rating_closed | PASS |
| /api/admin/schedule | PUT | replace the current dive | 200 version 2 | 200 {"ok":true,"daily":{"date":"dive-3","puzzleNumber":3,"promptIds":["big-ten","nameaboba | PASS |
| /api/daily/today | POST | wrong method | 405 | 405  | PASS |
| /api/daily/today | PUT | wrong method | 405 | 405  | PASS |
| /api/daily/today | PATCH | wrong method | 405 | 405  | PASS |
| /api/daily/today | DELETE | wrong method | 405 | 405  | PASS |
| /api/daily/{date}/reveal | POST | wrong method | 405 | 405  | PASS |
| /api/daily/{date}/reveal | PUT | wrong method | 405 | 405  | PASS |
| /api/daily/{date}/reveal | PATCH | wrong method | 405 | 405  | PASS |
| /api/daily/{date}/reveal | DELETE | wrong method | 405 | 405  | PASS |
| /api/run/start | GET | wrong method | 405 | 405  | PASS |
| /api/run/start | PUT | wrong method | 405 | 405  | PASS |
| /api/run/start | PATCH | wrong method | 405 | 405  | PASS |
| /api/run/start | DELETE | wrong method | 405 | 405  | PASS |
| /api/run/{runId} | POST | wrong method | 405 | 405  | PASS |
| /api/run/{runId} | PUT | wrong method | 405 | 405  | PASS |
| /api/run/{runId} | PATCH | wrong method | 405 | 405  | PASS |
| /api/run/{runId} | DELETE | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/prompt/{i} | POST | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/prompt/{i} | PUT | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/prompt/{i} | PATCH | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/prompt/{i} | DELETE | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/answer | GET | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/answer | PUT | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/answer | PATCH | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/answer | DELETE | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/finish | GET | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/finish | PUT | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/finish | PATCH | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/finish | DELETE | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/quit | GET | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/quit | PUT | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/quit | PATCH | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/quit | DELETE | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/details | POST | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/details | PUT | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/details | PATCH | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/details | DELETE | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/rank | POST | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/rank | PUT | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/rank | PATCH | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/rank | DELETE | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/rating | PUT | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/rating | PATCH | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/rating | DELETE | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/report | PUT | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/report | PATCH | wrong method | 405 | 405  | PASS |
| /api/run/{runId}/report | DELETE | wrong method | 405 | 405  | PASS |
| /api/answers | POST | wrong method | 405 | 405  | PASS |
| /api/answers | PUT | wrong method | 405 | 405  | PASS |
| /api/answers | PATCH | wrong method | 405 | 405  | PASS |
| /api/answers | DELETE | wrong method | 405 | 405  | PASS |
| /api/stats/public | POST | wrong method | 405 | 405  | PASS |
| /api/stats/public | PUT | wrong method | 405 | 405  | PASS |
| /api/stats/public | PATCH | wrong method | 405 | 405  | PASS |
| /api/stats/public | DELETE | wrong method | 405 | 405  | PASS |
| /api/stats/me | POST | wrong method | 405 | 405  | PASS |
| /api/stats/me | PUT | wrong method | 405 | 405  | PASS |
| /api/stats/me | PATCH | wrong method | 405 | 405  | PASS |
| /api/stats/me | DELETE | wrong method | 405 | 405  | PASS |
| /api/admin/session | POST | wrong method (with cookie) | 405 (404 also rejects) | 404 not_found | PASS |
| /api/admin/login | GET | wrong method (with cookie) | 405 (404 also rejects) | 404 not_found | PASS |
| /api/admin/import | GET | wrong method (with cookie) | 405 (404 also rejects) | 404 not_found | PASS |
| /api/admin/prompts | PUT | wrong method (with cookie) | 405 (404 also rejects) | 404 not_found | PASS |
| /api/admin/reports | DELETE | wrong method (with cookie) | 405 (404 also rejects) | 404 not_found | PASS |
| /api/admin/stats | PATCH | wrong method (with cookie) | 405 (404 also rejects) | 404 not_found | PASS |
| /api/admin/logout | POST | without a cookie | 200 or 401 | 200 {"ok":true} | PASS |
| /api/admin/logout | POST | valid | 200 cookie cleared | 200 {"ok":true} | PASS |
| /api/admin/logout | GET | old cookie replayed after logout | 401 | 200 {"configured":true} | **FAIL** |

## Extra checks run directly against the stores

Not part of `api-test.mjs`: run once through a temporary vitest file (since deleted), using PGlite for Postgres.
Re-running the script overwrites this file, including this section.

| Endpoint | Method | Test | Expected | Actual | Result |
|---|---|---|---|---|---|
| /api/run/{runId}/answer (Postgres) | POST | 8 right answers submitted in parallel | 1 accepted | 8 accepted, 8 counted, 8 submissions, total 60 | **FAIL** |
| /api/run/{runId}/answer (memory) | POST | same, calling the game code directly | 1 accepted | 8 accepted, total 210 while the prompt shows 60 | **FAIL** |
| /api/admin/login (Postgres) | POST | 11 tries in 2 s across a minute boundary, limit 5 | 5 allowed | 10 allowed | **FAIL** |
| /api/admin/login (memory) | POST | same | 5 allowed | 5 allowed | PASS |

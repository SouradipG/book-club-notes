# What the AI got wrong

## The main example: AI summary timeouts on the live site

### What the AI got wrong

The AI summary round was commit `20cbc54`. In it, the AI chose a 15 s timeout for the first bullet without ever measuring a real model call. Every summary test used a fake model, so all 369 tests passed. The tests were right about our own code. They just couldn't say anything about how long Gemini really takes.

In the same round it also set a 600-token output cap and left the model's thinking setting at its default. Neither turned out to be the cause.

### How it was caught

I tested the live site on my phone. With a few notes the summary worked, in about 2 s and 5.5 s. Then I added a seventh note on Frankenstein, and two tries in a row failed with "The AI took too long to answer", about 16 s after the request. The Vercel logs showed only the request line, with no reason: nothing about how long the model took or whether any text had arrived.

### What the measurements showed

Commit `f5a1d0b` added one log line per summary, with the time to the first chunk and the first bullet, the total time, the chunk count and the finish reason. Live runs on the same settings then logged:

| Run                    | First chunk | First bullet | Total     |
| ---------------------- | ----------- | ------------ | --------- |
| Frankenstein (earlier) | not logged  | 752 ms       | 906 ms    |
| Walden, 4 notes        | 445 ms      | 483 ms       | 595 ms    |
| Frankenstein, 5 notes  | 15,160 ms   | 15,216 ms    | 15,317 ms |

So the time to the first output varies widely on the free tier: from 0.4 s to 15 s, on the same model and settings. In the slow run, the whole answer took about 0.15 s once text started. All of the wait was before Google sent anything. The new log line is what showed that; before it, a timeout said nothing about where the time went. The old 15 s limit would have failed that run.

### How it was fixed

What matters is headroom on the first-bullet timeout, plus the log line:

- **f5a1d0b:** raised the timeout to 25 s and added the log line.
- **Round 11:** after the measurements above, raised it to 35 s and the total to 50 s, still under Vercel's 60 s function limit.

Two changes from `f5a1d0b` stay in as precautions, not fixes:

- **Thinking level set explicitly to minimal.** Google documents minimal as already the default for `gemini-3.5-flash-lite`, so it guards against a change of `GEMINI_MODEL`.
- **Output cap raised from 600 to 2048 tokens.** Thinking tokens count towards the cap, so it could otherwise cut an answer short.

The thinking setting may not have been the cause at all: the slow run above happened with it in place.

### What I took from it

- **Fake-model tests prove our own logic, not the provider.** They cover limits, streaming and give-back. They say nothing about the provider's latency or settings.
- **Measure a real call before choosing timeouts.** On the free tier, measure several calls: one fast run proves nothing about the slow ones.
- **Add the diagnostic log before you need it.** Without it, the first failure only says that something went wrong, not why.

## Other misses caught along the way

- **Escapes that weren't escapes (fixed in `37fb9b1`):** the round 1 test file for the note-text rule (`ad7ca3e`) said "Escapes keep the exact code points visible". It actually held 8 literal invisible or look-alike characters: a combining accent, zero-width joiners, a non-breaking space and other wide spaces. That happened because plain `\uXXXX` escapes were turned into the real characters on their way into the file. The AI found it with a scan for literal characters in the next round, and from then on used braced escapes (`\u{200D}`) and scanned every file it wrote.
- **Saves hanging on "Saving..." while offline (fixed in `d724ac8`):** I found this in my full test pass on the live site, in airplane mode on the phone and in a browser with the network switched off. A save sat on "Saving..." and then went through on its own when the connection came back.
  - **Cause:** the data library (TanStack Query) pauses mutations while the browser is offline and replays them on reconnect.
  - **Fix:** saves now run straight away and fail with "You're offline". A 10 s timeout aborts stuck requests, so nothing is sent later behind the reader's back.
- **A module missing from the Vercel bundle (caught before deploy, in `20cbc54`):** the server bundle left out `gcp-metadata`, which MongoDB loads only optionally but the Gemini SDK needs at startup. The AI caught it before deploying by loading the actual bundle, which failed with "Cannot find module 'gcp-metadata'". It now bundles that module.

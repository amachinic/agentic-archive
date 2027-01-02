# Does combining skills give better results?

Written before any result was seen. Changes after this point are listed at the end, with the reason.

**Question.** Does a combination beat the same model asked once for the same thing, and the same model given the same number of tries?

**Who competes.** All three use one writer model, the same search results from the archive, the pictures and the records.
- together: the ability as it ships (essay, exhibition)
- once: one request, no method
- retry: the same one request, then two rounds of looking again and improving. This is the strict rival: if combining only wins because it gets more calls, it will not beat this.

**Requests.** Practice requests are mine and only for improving the work. The final ones are written by another model that knows nothing of the test, drawn with a fixed random number, and used once. 12 requests, each as an essay and as an exhibition: 24 pairs.

**Judging.** Two judge models see the pictures, the title, idea, introduction, order and labels, laid out the same way, never who made which. References, wall plans and permissions are hidden, because only one side has them. Each judge sees each pair twice with the places swapped. A pair scores 0 to 1 for the combination over the four answers.

**Is the judge any good?** Two checks that it must pass, or the result is void:
- planted: a finished piece against itself with the labels moved to the wrong pictures. It must choose the right one at least 90% of the time.
- same against same: two runs of "once". Neither side may be favoured (35% to 65%).

**Also counted, with no opinion on style.** Each picture chosen: does it fit the request? Each label: is anything in it untrue of the picture? The reader sees one picture at a time and not who chose it.

**Known answers.**
- attribution: archive pictures whose maker is filed and on public record, with the name hidden. Right, wrong, or "can't say". Score: right minus wrong.
- fill a gap: of the first 12 finds, how many really show the thing asked for, against one plain search.

**Pass mark.** Combining is called better only if the 95% range (resampled by request) is above 50%, against "once" and against "retry". Anything else is reported as not proven, or worse.

**Limits known now.** Writer and judges are all Claude models, because no other key is available here; the live site writes with another model. No human judge until the blind page is filled in. Not tested head to head: vocabulary, taste (needs real choices), map of influence (a lookup).

## Changed after this point

All of this was settled on practice requests. The final requests were drawn before the first practice result and not looked at while building.

**The test**
- The writer runs without thinking first and at low effort, because the live site's writer doesn't think first either. Same for all sides.
- The wording about which number is a picture's id was made clearer for all sides, after every side lost pictures to it.
- retry went from two extra rounds to eight (nine calls), so it never has fewer tries than the combination.
- Known answers moved to their own file, `known.ts`. A maker's name is hidden from both sides. 30 pictures and 15 gaps, drawn by a fixed random number. "cyanotype" was left out of the gaps because it was tried while building. An answer that says "empty" in words counts as "can't say", for both sides.
- The filed maker is taken as the right answer. Some filings are themselves arguable (a sitter, a publisher), which costs both sides alike.

**The combinations**, because the first practice round went 0% against once and 2% against retry (11 pairs, judges sound: planted faults caught 100%)
- essay, exhibition: rebuilt in `lib/abilities/studio.ts`. Every candidate is looked at before one is chosen; each picture is read closely before anything is written; the last reader can swap, cut, reorder and mend. Second practice round: 85% (69 to 98) against once, 67% (50 to 85) against retry, when retry still had five calls.
- From the judges' reasons for the losses in that round: the opening is written last, the idea is tried on every picture, each label is checked against its picture.
- fill a gap: searches in a catalogue's own words, then looks at what came back and drops what isn't one.
- attribution: guesses more names, because each is checked; then a second look, beside museum works, that tries to prove the name wrong.
- A fault found on the way: the Art Institute refuses picture requests without its own header, so abilities that compare pictures had not been seeing most of its works.
- Two more practice rounds after that. Against once: 88%, then 79% (69 to 90). Against retry, which by then had seven and then nine calls: 56% (35 to 77), then 60% (35 to 83). Changes between them: two curators plan apart and the better plan is taken; the pictures lead and the idea follows; shorter labels; a fault where a corrected label could land on the wrong picture. Tuning stopped there.
- attribution did no better than asking once in four practice rounds (right minus wrong, per picture: -0.13, -0.04, -0.25, -0.17).

**The answer key for makers** was looked at, picture by picture, before either side answered. Nineteen were left out because what is filed names the sitter, the subject or a quoted author, or a private person, and replaced from a second draw. One practice picture showed why: it is filed under Georgia O'Keeffe, who is the sitter.

The final run comes after this line.

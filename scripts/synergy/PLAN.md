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

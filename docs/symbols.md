# Personality symbols: ChatGPT prompt

> Optional. The 34 built-in SVG symbols already ship in `assets/symbols/`. Only use this if you want to replace them with generated art (and check it first; generic AI icons often look off).

Generate one symbol per personality (34). Do it in 4 batches of about 9 so the style stays consistent, and paste the STYLE block at the start of every batch.

## STYLE (paste first, every batch)

```
Create a set of minimalist emblem icons for a personality-quiz app. One icon per personality below.
Style rules, identical for every icon:
- Bold flat glyph, single solid black colour on a pure white background. No gradients, no shading, no other colours, no text or letters.
- Geometric, slightly playful, thick consistent stroke weight, rounded corners, like a sticker or a modern app badge.
- One clear central object (not a face, not a person), centred, with generous padding, fitting a square canvas.
- Metaphor-driven: the symbol should visually represent the personality idea, not spell it out.
- Square 1024x1024. Each icon as a separate image.
Do not add captions. I will say "next" after each image.
```

## PERSONALITIES (paste one batch of ~9 lines after the style block)

```
1. architect | The Architect | You came to build, and you built a lot.
2. owl | The Night Owl | Your best ideas show up after dark.
3. lark | The Early Bird | Coffee, then Claude.
4. delegator | The Delegator | Why do it alone when you can run a team?
5. shipper | The Shipper | If it is not committed, it did not happen.
6. toolsmith | The Toolsmith | You built the tools that build the things.
7. marathoner | The Marathoner | You do not start a session. You move in.
8. speedrunner | The Speedrunner | In, done, next.
9. wordsmith | The Wordsmith | Your keyboard has a voice.
10. detective | The Detective | No bug survives you.
11. explorer | The Explorer | A new project every time you blink.
12. diplomat | The Diplomat | Manners, even with machines.
13. pair_programmer | The Pair Programmer | Two minds, one keyboard.
14. backseat_driver | The Backseat Driver | Eyes on the road, hand on the Esc key.
15. perfectionist | The Perfectionist | Almost right is still wrong.
16. minimalist | The Minimalist | Few words. Whole systems.
17. spec_writer | The Spec Writer | You write the brief before the first line of code.
18. tinkerer | The Tinkerer | Why use it as intended?
19. night_shift_founder | The Night-Shift Founder | The day job is the side project. The side project is the dream.
20. sprinter | The Sprinter | Silence, silence, then everything at once.
21. refactorer | The Refactorer | It works. Now make it beautiful.
22. orchestrator | The Orchestrator | You do not play an instrument. You conduct.
23. collector | The Collector | One more plugin. This one is the last one. Probably.
24. comeback_kid | The Comeback Kid | Gone for a while. Back with a plan.
25. weekend_warrior | The Weekend Warrior | Monday to Friday is for someone else.
26. polyglot | The Polyglot | Whatever language the problem speaks.
27. cartographer | The Cartographer | Map the territory before you walk it.
28. closer | The Closer | You do not leave things half-done.
29. creature_of_habit | The Creature of Habit | Same time, same place, same results.
30. specialist | The Specialist | Deep, not wide.
31. frontier_chaser | The Frontier Chaser | If there is a bigger model, you are already on it.
32. streaker | The Streaker | Do not break the chain.
33. skeptic | The Skeptic | Trust, but verify. Then verify again.
34. power_user | The Power User | You do not use Claude. You run on it.
```

Each line is: number. file name (key) | name | vibe.

## After generating

1. Download each image and rename it to its key, for example `architect.png`.
2. Transparent background is optional: either ask ChatGPT "remove the white background, keep only the black glyph, PNG with transparency", or leave it white (the build turns brightness into transparency).
3. Put all files in `assets/symbols/` and rebuild. Each card then shows the matching symbol; missing ones fall back to a generated emblem.

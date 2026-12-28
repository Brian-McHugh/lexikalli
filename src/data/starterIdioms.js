/**
 * Curated everyday English idioms for LexiKalli — 5 high-frequency visual idioms
 * tailored for a 27-year-old French visual learner, linking vivid literal imagery
 * to real meaning and familiar French equivalents.
 *
 * Syntax inside `example`:
 *   [phrase]  -> emphasized idiom phrase
 *
 * Syntax inside `hook`, `frenchTrap`, `commonMistake`:
 *   ==text==  -> inline highlight mark
 */

export const STARTER_IDIOMS = [
  {
    id: 'idiom-break-a-leg',
    category: 'idiom',
    photo: './images/cards/idiom-break-a-leg.webp',
    isStarter: true,
    expression: 'break a leg',
    meaning: 'Good luck! (before a big moment)',
    literal: 'Snap a bone — sounds terrifying word-for-word!',
    phonetic: 'BRAYK ə LEG',
    photoCaption: 'Superstitious "Good luck!"',
    speechCue: 'everyday English idiom "break a leg", spoken warmly and enthusiastically as a good-luck wish',
    frenchEquiv: 'Merde ! · Bonne chance !',
    hook: 'Stepping into the spotlight — superstitious good-luck cheer\nSounds wild literally, just like French =="Merde !"==',
    example: 'You\'re going to crush that client pitch — [break a leg]!',
    commonMistake: {
      wrong: 'Taking it literally — or thinking someone is wishing you harm',
      right: 'Say "Break a leg!" warmly before a pitch, interview, or big night',
    },
    frenchTrap:
      'In theater superstition, wishing "good luck" directly was considered bad luck — so English speakers say ==break a leg== instead! French has the exact same playful twist: you say =="Merde !"== to wish someone luck before an exam, interview, or show.',
    quiz: {
      prompt: 'Your best friend is about to walk into a huge job interview. What encouraging phrase do you text her?',
      hint: 'English uses a playful superstitious phrase — just like French "Merde !"',
    },
  },
  {
    id: 'idiom-spill-the-beans',
    category: 'idiom',
    photo: './images/cards/idiom-spill-the-beans.webp',
    isStarter: true,
    expression: 'spill the beans',
    meaning: 'Reveal a secret or tell the juicy news',
    literal: 'Knock over a jar of beans everywhere',
    phonetic: 'SPIL ðə BEENZ',
    photoCaption: 'Let the secret tumble out',
    speechCue: 'everyday English idiom "spill the beans", spoken with playful curiosity and natural phrasing',
    frenchEquiv: 'Cracher le morceau · Vendre la mèche',
    hook: 'Jar of beans tumbling out across the café table\nLet the secret slip — French =="cracher le morceau"==',
    example: 'Okay, how did the date go last night? Come on, [spill the beans]!',
    commonMistake: {
      wrong: 'Saying "spit the piece" (word-for-word from "cracher le morceau")',
      right: '"Spill the beans!" (or the newer slang "spill the tea!")',
    },
    frenchTrap:
      'In French you "spit the piece" (==cracher le morceau==) or "sell the wick" (==vendre la mèche==). In English, once secrets tumble out you can\'t put them back in the jar — you ==spill the beans==! With friends, you\'ll also hear "spill the tea" for fun gossip.',
    quiz: {
      prompt: 'Your friend is smiling mysteriously about a surprise weekend trip and you want every detail. You say: "Come on, ___!"',
      hint: 'Picture a jar tipping over on a café table and letting the secret tumble out.',
    },
  },
  {
    id: 'idiom-under-the-weather',
    category: 'idiom',
    photo: './images/cards/idiom-under-the-weather.webp',
    isStarter: true,
    expression: 'under the weather',
    meaning: 'Feeling slightly sick, tired, or off today',
    literal: 'Stuck underneath dark rain clouds',
    phonetic: 'UN-dər ðə WEH-ðər',
    photoCaption: 'A little sick or rundown',
    speechCue: 'everyday English idiom "under the weather", spoken gently and naturally as a single smooth phrase',
    frenchEquiv: 'Ne pas être dans son assiette',
    hook: 'Cozy tea in a knit blanket while rain clouds roll outside\nFeeling a bit off — French =="pas dans son assiette"==',
    example: 'I\'m skipping Pilates tonight — I\'ve been feeling a bit [under the weather].',
    commonMistake: {
      wrong: 'Saying "I\'m not in my plate today" (literal French translation!)',
      right: '"I\'m feeling a bit under the weather today"',
    },
    frenchTrap:
      'French says =="ne pas être dans son assiette"== (not in your plate!), which makes English speakers smile in confusion. English sailors used to rest below deck away from bad storms — so mild sickness is ==under the weather== (always for light colds or fatigue, not emergencies).',
    quiz: {
      prompt: 'You wake up with a mild cold and want to tell your team you\'re working from home. You\'re feeling a bit ___.',
      hint: 'Think of cozy tea on a rainy afternoon — the English twin of "pas dans son assiette".',
    },
  },
  {
    id: 'idiom-piece-of-cake',
    category: 'idiom',
    photo: './images/cards/idiom-piece-of-cake.webp',
    isStarter: true,
    expression: 'piece of cake',
    meaning: 'Super easy, effortless',
    literal: 'A sweet slice of cake on a plate',
    phonetic: 'PEES əv KAYK',
    photoCaption: 'Super easy & effortless',
    speechCue: 'everyday English idiom "piece of cake", spoken briskly and cheerfully with crisp pronunciation',
    frenchEquiv: 'C\'est du gâteau !',
    hook: 'Fluffy café slice of cake — zero effort to enjoy\nSuper easy — almost exact twin of =="c\'est du gâteau"==',
    example: 'After all that practice, the presentation was a [piece of cake]!',
    commonMistake: {
      wrong: 'Saying "It\'s of the cake" or "It\'s cake!"',
      right: '"It\'s a piece of cake!" (always include "a piece of")',
    },
    frenchTrap:
      'Rare gift: English and French picked the exact same dessert! French =="c\'est du gâteau"== maps straight to ==a piece of cake== — just keep the full phrase **"a piece of cake"** (bonus spelling cue: a **PIE**ce of cake!).',
    quiz: {
      prompt: 'You finished a tricky work deck in half the time and it felt totally effortless. It was a ___!',
      hint: 'Almost word-for-word identical to French "c\'est du gâteau !"',
    },
  },
  {
    id: 'idiom-cost-an-arm-and-a-leg',
    category: 'idiom',
    photo: './images/cards/idiom-cost-an-arm-and-a-leg.webp',
    isStarter: true,
    expression: 'cost an arm and a leg',
    meaning: 'Way too expensive!',
    literal: 'Pay for something with your own arm and leg',
    phonetic: 'KAWST ən ARM ənd ə LEG',
    photoCaption: 'Absurdly expensive!',
    speechCue: 'everyday English idiom "cost an arm and a leg", spoken expressively with lively natural rhythm',
    frenchEquiv: 'Coûter un bras · Coûter les yeux de la tête',
    hook: 'Wide-eyed double-take at a boutique window price tag\nWay too pricey — French =="coûter un bras"== (plus a leg!)',
    example: 'That tiny sunlit studio downtown [costs an arm and a leg].',
    commonMistake: {
      wrong: 'Saying "It costs the eyes of the head" (from French!)',
      right: '"It costs an arm and a leg!" (French "coûter un bras" + a leg)',
    },
    frenchTrap:
      'French already says =="coûter un bras"== (cost an arm) or =="coûter les yeux de la tête"== (cost the eyes of the head). English simply cranks up the drama by adding a leg too: ==cost an arm and a leg==!',
    quiz: {
      prompt: 'Your friend asks why you didn\'t book that last-minute boutique hotel in Paris. You laugh: "It ___!"',
      hint: 'Just like French "coûter un bras" — English adds a second body part!',
    },
  },
];

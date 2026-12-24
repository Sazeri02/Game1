// What a native speaker is told before they read a language, and what I was least sure of when I
// drafted it. Printed into docs/steam/languages/ by tools/reviewsheets.mjs.

/** For every language: the people in it, and what may not be changed. */
export const EVERYBODY = `- **What it is.** A 1970s sports broadcast that takes itself a little too seriously. The voice is dry, warm and short. If a joke
  does not work in your language, write a different joke of the same length; nobody will compare.
- **Ray** commentates and is an optimist. He is a man. **Babs** once won a silver medal and has not forgiven anybody. She is a
  woman. They like each other, and she always gets the last word.
- **The Controller** runs the channel and would rather be showing a series about canals. He is a man in every language that has
  to choose.
- **Rivals.** Women: Okafor, Ferrán, Duval, Desta, Halvorsen. Men: Vance, Lund, Wrona, Arata, Whitlock, Quintero, Clarke. Each
  writes letters in a voice: Wrona three words at a time, Lund as if to a committee, Halvorsen clipped, Clarke all exclamation
  marks, Arata politely, like a schoolboy.
- **The player** can be anybody, so nothing should say whether they are a man or a woman. That is why some sentences go a long
  way round. If yours goes too far round, say so.
- **{things in brackets}** are filled in by the game: a name, a number, an event, a button. Keep every one of them, spelled as it
  is, wherever in the sentence you need it.
- **¦** stands between the plural forms of one line, in the order your language counts: the sheet's first page says which.
- **Length.** The game prints a long line smaller, and moves on if it will not fit. Anything much longer than the English is
  worth shortening if you can see how.
- **Do not change** SHOWTIME where it is in Latin letters, the rivals' names, or the names of keys and buttons.`;

/** The words that turn up everywhere: if one of these is wrong it is wrong a hundred times, so they come first. */
export const TERMS = ["SHOWTIME", "Retake", "Summer Games", "Sunset Circuit", "The Rival Tour", "Party night", "Half-time Show", "Easy", "Normal", "Hard", "Legend", "The coach", "Bloopers", "Personal best", "PB", "The toast of the coast", "The Evening Stripe", "Settings", "The Sofa", "100m Dash", "110m Hurdles", "Long Jump", "High Jump", "Pole Vault", "Javelin Throw", "Hammer Throw", "50m Freestyle", "10m Platform", "Trampoline", "Weightlifting", "Archery", "Clay Shooting", "4×100m Relay"];

/** The first minutes, and the jokes that lean on English: read these before anything else. */
export const FIRST = [
    "Good evening, and welcome to the Summer Games. There is a new face in lane four.",
    "The Controller has given us until week ten. After that it is canals.",
    "The test card did better. It has a nicer hat.",
    "Half-way! And a viewer in Grimsby has named a dog after you, Babs.",
    "Same time next year", "Champion, quietly", "Sofa So Good", "Room on the Mantelpiece", "Well, You Were There", "One for the Christmas Tape",
    "Flat on face, top of table", "Two heads better than seven", "Last, and loved", "Rain stops nothing",
    "Marrow judge resigns, page 5. Marrow comments, page 6.", "The Saturday Job Invitational", "The One With the Fireworks",
    "It will.", "Go on, then.", "For when it goes off again.", "You will know you have them on.", "Would hold your towel", "Fell about", "A whisker in it",
    "They were too good for themselves. It will not last.", "Lovely manners. Terrible television.", "Riveting. Back to you, Ray.",
    "Kinder timing", "House rules", "The idea of it",
];

/** Order of plural forms, as the reader will meet them. */
export const FORMS = { de: "one ¦ all others", es: "one ¦ whole millions ¦ all others", fr: "none or one ¦ whole millions ¦ all others", "pt-BR": "none or one ¦ whole millions ¦ all others", pl: "1 ¦ 2, 3, 4 ¦ 5 and up ¦ fractions", ru: "1, 21, 31 ¦ 2, 3, 4 ¦ 5 and up ¦ fractions", tr: "one ¦ all others", ja: "one form only", ko: "one form only", "zh-Hans": "one form only" };

/** What was decided, and what I would ask you. */
export const NOTES = {
    de: ["The player is *du*. An event is a *Wettkampf*; the store page says *Disziplin*, which reads better in a list. Say if the two should be one.", "SHOWTIME stays English, as in *Showtime!* A Retake is a *Neue Klappe*, from the film set.", "Farming News is *Landfunk*. Is that still funny to anybody under fifty?", "Sentences avoid *der Athlet / die Athletin*. Tell me where it shows."],
    es: ["European Spanish, *tú* and *vosotros*. Steam shows it in Latin America too: tell me which words would jar there (*mando*, *ordenador*, *coger*, *americana*).", "Bloopers are *pifias*. A meeting is a *mitin*, which athletics uses and politics uses more: is *reunión* better?", "The booth says *chérie* for Duval, in French on purpose."],
    fr: ["The player is *tu*, a group is *vous*. A Retake is *On la refait*, used as a noun in places (*un « on la refait »*). Does it hold up?", "The crowd's stripe is *le ruban* on the screen, and the newspaper is *La Bande du soir*. The two no longer rhyme with each other as they do in English.", "Bloopers are *le bêtisier*, and one of them is *une gaffe*.", "Spaces before ! ? : ; are no-break spaces already. Please keep them."],
    "pt-BR": ["The player is *você*. An event is a *prova*, a meeting a *torneio*, bloopers are *micos*.", "The channel pun (*canal* is both) is used on purpose wherever the canals come up. Is it too much?", "Trampoline is *Trampolim*, which can also be a diving board. Is *Cama elástica* what people say?"],
    pl: ["The player is *ty*. Past tenses with a gender were avoided by writing about the player and rivals in the present, or with nouns; some headlines may sound clipped. Mark any that sound translated.", "Names are never declined: *rywal: {rival}*, not *z {rival}*. Tell me where that hurts.", "A Retake is a *dubel*, bloopers are *wpadki*, clays are *rzutki*."],
    tr: ["The player is *sen*. Endings are never put on a {blank}, because vowel harmony and the apostrophe depend on what goes in. That is why some sentences name somebody and then start again.", "An event is a *yarış* while it is being run and a *branş* in a list. Is the change noticeable?", "Capitals follow Turkish rules (i → İ). If you see an I that should be İ, note where."],
    ru: ["The player is *ты*. Past tenses were avoided for the player and for rivals (they have a gender); some lines went into the present or to nouns. Mark any that sound translated.", "Names are not declined: *соперник: {rival}*. A blank never has an ending.", "SHOWTIME is *ШОУТАЙМ*. Too English? *Звёздный час* was the other idea.", "An event is a *вид*, a meeting a *турнир*, bloopers are *ляпы*."],
    ja: ["Babs speaks as a lively older woman (*〜わ, 〜のよ*), Ray in *です・ます*. Does she turn into a cartoon?", "Rivals' names stay in Latin letters, as printed on the scoreboard. Would katakana read better in Ray and Babs's lines?", "Headlines drop particles and end on nouns, as newspapers do. Marrows became pumpkins.", "Numbers of viewers are counted in 万."],
    ko: ["The booth speaks *해요*체, the interface is short, headlines leave the particles off. The rivals' letters use *해요* or *해*, by character.", "No particle is put straight after a {blank}, because it depends on the last letter. If a line sounds as if something has been cut out, that is why.", "Rivals' names stay in Latin letters. Would Hangul read better?", "Summer Games is *여름 대회*, to stay away from the word for the Olympics."],
    "zh-Hans": ["The player is *你*. SHOWTIME is *好戏时刻*, a Retake is *重拍*.", "Rivals' names stay in Latin letters. Would Chinese versions read better in the booth's lines?", "Players whose Steam is in Traditional Chinese are shown this too. Would they rather have English?", "Marrows became pumpkins, and Grimsby became 铁岭. Too much, or not enough?"],
};

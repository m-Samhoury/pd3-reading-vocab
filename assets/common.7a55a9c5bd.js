/* Interface strings in Danish and English. Content (definitions, examples) is bilingual in the data itself.
   t("key", a, b) replaces {0}, {1} … with the arguments. */
const I18N = {
  // shared
  "nav.overview": ["I dag", "Today"], "nav.study": ["Studieark", "Study sheet"],
  "nav.flash": ["Flashcards", "Flashcards"],
  "nav.assisted": ["Guidet læring", "Assisted learning"], "nav.find": ["Find ord", "Find a word"], "nav.oral": ["Mundtlig", "Oral"],
  "nav.write": ["Skriv", "Write"], "nav.read": ["Læs", "Read"], "nav.words": ["Ord", "Words"],
  "lang.button": ["English", "Dansk"], "lang.title": ["Skift sprog til engelsk", "Switch language to Danish"],
  "freq.one": ["{0} prøve · {1}×", "{0} exam · {1}×"], "freq.many": ["{0} prøver · {1}×", "{0} exams · {1}×"],
  "freq.guide": ["fra guiden", "from the guide"],
  "sense.use": ["Brug: ", "Usage: "], "sense.syn": ["Synonymer: ", "Synonyms: "], "sense.ant": ["Modsat: ", "Opposite: "],
  "sense.group": ["Gruppe: ", "Group: "], "sense.unverified": ["Ikke tjekket i Den Danske Ordbog", "Not verified against Den Danske Ordbog"],
  "wo.title": ["Ordstilling ", "Word order "],
  "entry.guide": ["Nævnt i Sokolova-guiden – findes ikke i disse prøver", "Named in the Sokolova guide – not found in these exams"],
  "entry.fromexam": ["Fra prøverne", "From the exams"],
  "reg.formal": ["formelt", "formal"], "reg.bookish": ["skriftsprog", "bookish"], "reg.spoken": ["talesprog", "spoken"],
  "footer": ["Kilde: Prøve i Dansk 3, Læseforståelse 1–3, nov. 2022 – maj 2024 (SIRI). Definitionerne er skrevet til dette værktøj og tjekket i Den Danske Ordbog (ordnet.dk). Engelske ord (EN) fra Wiktionary (CC BY-SA 4.0). Fremskridt gemmes kun i denne browser.",
             "Source: Prøve i Dansk 3, Læseforståelse 1–3, Nov 2022 – May 2024 (SIRI). Definitions written for this study tool and checked against Den Danske Ordbog (ordnet.dk). English words (EN) from Wiktionary (CC BY-SA 4.0). Progress is stored only in this browser."],
  "tier1.h": ["Forbinderord", "Connectors"], "tier1.p": ["Tier 1 · forbinderord ordnet efter logisk relation", "Tier 1 · connectors grouped by logical relation"],
  "tier2.h": ["Ord fra opgaverne", "Words from the questions"], "tier2.p": ["Tier 2 · ord fra spørgsmål, svarmuligheder og huller i L3", "Tier 2 · words from questions, answer options and L3 gaps"],
  "tier3.h": ["Ord fra teksterne", "Words from the texts"], "tier3.p": ["Tier 3 · hyppige ord i læseteksterne", "Tier 3 · frequent words in the reading texts"],
  "count.words": ["{0} ord", "{0} words"],
  // study sheet
  "study.title": ["Studieark", "Study sheet"],
  "study.intro": ["{0} ord fra {1} prøver (nov. 2022 – maj 2024): {2} forbinderord, {3} ord fra opgaverne og {4} ord fra teksterne.",
                  "{0} words from {1} exams (Nov 2022 – May 2024): {2} connectors, {3} question words and {4} text words."],
  "study.search": ["Søg ord, betydning eller eksempel…", "Search words, meanings or examples…"],
  "study.jump": ["Gå til gruppe…", "Jump to group…"], "study.all": ["Alle", "All"], "study.filters": ["Filtre", "Filters"],
  "f.group": ["Gruppe", "Group"], "f.class": ["Ordklasse", "Word class"], "f.exam": ["Prøve", "Exam"], "f.part": ["Del", "Part"],
  "f.ddo": ["Tjek i DDO", "DDO check"], "f.any": ["Alle", "Any"], "f.verified": ["Verificeret", "Verified"], "f.unverified": ["Ikke verificeret", "Not verified"],
  "f.hideEn": ["Skjul engelsk", "Hide English"], "f.hideDa": ["Skjul dansk", "Hide Danish"],
  "f.expand": ["Fold alle ud", "Expand all"], "f.collapse": ["Fold sammen", "Collapse all"], "f.print": ["Print", "Print"],
  "f.allGroups": ["Alle grupper", "All groups"], "f.allClasses": ["Alle ordklasser", "All word classes"],
  "f.allExams": ["Alle prøver", "All exams"], "f.allParts": ["Alle dele", "All parts"],
  "grp.hide": ["Skjul", "Hide"], "grp.show": ["Vis", "Show"], "grp.see": ["(se {0})", "(see {0})"],
  "study.empty": ["Ingen ord passer til søgningen.", "No words match your search."],
  // flashcards – learn
  "fl.title": ["Flashcards", "Flashcards"], "tab.learn": ["Lær", "Learn"], "tab.test": ["Test", "Test"],
  "fl.deck": ["Bunke", "Deck"], "fl.shuffle": ["Bland", "Shuffle"], "fl.reverse": ["Omvendt (definition → dansk)", "Reverse (definition → Danish)"],
  "deck.t1": ["Kun Tier 1 – forbinderord", "Tier 1 only – connectors"], "deck.t12": ["Tier 1 + 2", "Tier 1 + 2"],
  "deck.all": ["Alle ord", "All words"], "deck.due": ["Skal gentages i dag", "Due today"], "deck.groups": ["Tier {0} – grupper", "Tier {0} – groups"],
  "m.known": [" kan du", " known"], "m.learning": ["{0} i gang · {1} skal gentages", "{0} learning · {1} due"],
  "due.today": ["{0} skal gentages i dag", "{0} due today"], "card.count": ["Kort {0} / {1}", "Card {0} / {1}"],
  "front.which": ["Hvilket dansk ord? · tryk for at vende", "Which Danish word? · tap to flip"],
  "face.title": ["Forsiden viser", "Card front shows"], "face.word": ["Ordet", "The word"],
  "face.context": ["Ordet i en sætning", "Word in a sentence"], "face.meaning": ["Betydningen", "The meaning"],
  "front.ctx": ["Hvad betyder det markerede ord her? · tryk for at vende", "What does the marked word mean here? · tap to flip"],
  "ctx.src": ["Fra prøven {0} · {1}", "From the {0} exam · {1}"],
  "ctx.example": ["Eksempel – ordet står ikke i en prøvesætning", "Example – the word is not in an exam sentence"],
  "front.sense": ["betydning 1 af {0}", "sense 1 of {0}"], "front.tap": ["Tryk eller mellemrum for at vende", "Tap or press Space to flip"],
  "card.aria": ["Flashcard – tryk mellemrum for at vende", "Flashcard – press Space to flip"], "card.backAria": ["Kortets bagside: {0}", "Back of card: {0}"],
  "done.h": ["Færdig for nu", "All done for now"], "none.h": ["Intet at gentage lige nu", "Nothing to review right now"],
  "done.p": ["Du har gennemgået {0} kort.", "You reviewed {0} cards."], "none.p": ["Alle kort i bunken er planlagt til senere.", "All cards in this deck are scheduled for later."],
  "practise": ["Øv hele bunken alligevel", "Practise the whole deck anyway"],
  "g.no": ["Kan ikke", "Don't know"], "g.almost": ["Næsten", "Almost"], "g.yes": ["Kan den", "Know it"],
  "fl.keys": ["Mellemrum/Enter vender kortet · ← / → går til forrige/næste ord · 1 / 2 / 3 giver karakter · på mobil: tryk for at vende, swipe for forrige/næste.",
               "Space/Enter flips the card · ← / → go to the previous/next word · 1 / 2 / 3 grade it · on mobile: tap to flip, swipe for previous/next."],
  "fl.export": ["Eksportér fremskridt", "Export progress"], "fl.import": ["Importér", "Import"], "fl.reset": ["Nulstil", "Reset"],
  "nav.prev": ["Forrige", "Previous"], "nav.next": ["Næste", "Next"],
  "g.help": ["Karakteren styrer, hvornår ordet kommer igen: Kan ikke = om lidt, Næsten = snart igen, Kan den = om nogle dage.",
             "Your grade decides when the word comes back: Don't know = in a moment, Almost = again soon, Know it = in a few days."],
  "fl.storage": ["Din browser gemmer ikke data her, så fremskridt forsvinder, når siden lukkes. Brug Eksportér for at gemme dem.",
                 "Your browser does not store data here, so progress is lost when the page closes. Use Export to keep it."],
  "imp.notfile": ["Ikke en PD3-fil med fremskridt", "Not a PD3 progress file"],
  "imp.confirm": ["Vil du erstatte dine nuværende fremskridt med filen?", "Replace your current progress with the imported file?"],
  "imp.done": ["Fremskridt importeret for {0} kort.", "Imported progress for {0} cards."], "imp.fail": ["Import mislykkedes: {0}", "Import failed: {0}"],
  "reset.confirm": ["Nulstil alle flashcard-fremskridt? (Testhistorikken bevares.)", "Reset all flashcard progress? (Test history is kept.)"],
  // flashcards – test
  "t.scope": ["Ord i testen", "Words in the test"], "t.new": ["Ny test · 10 spørgsmål", "New test · 10 questions"],
  "t.info": ["Standard: 50 % Tier 1, 30 % Tier 2, 20 % Tier 3 – ord du ofte svarer forkert på, kommer oftere. Udfyld-hullet-spørgsmål bruger de rigtige sætninger og svarmuligheder fra Læseforståelse 3, når det er muligt.",
             "Default: 50 % Tier 1, 30 % Tier 2, 20 % Tier 3 – words you often get wrong come up more often. Gap-fill questions use the real sentences and answer options from Læseforståelse 3 where possible."],
  "t.results": ["Resultater", "Results"],
  "scope.mix": ["Blandet (50/30/20 pr. tier)", "Mixed (50/30/20 by tier)"], "scope.conn": ["Kun forbinderord", "Connectors only"],
  "q.def": ["Hvilket ord passer til definitionen?", "Which word matches the definition?"],
  "q.l3": ["Udfyld hullet – rigtig opgave fra Læseforståelse 3 ({0}, hul {1})", "Fill the gap – real Læseforståelse 3 item ({0}, gap {1})"],
  "q.gap": ["Udfyld hullet", "Fill the gap"], "q.rel": ["Hvilket forbinderord udtrykker denne logiske relation?", "Which connector expresses this logical relation?"],
  "q.en": ["Hvad betyder ordet på engelsk?", "What does the word mean in English?"],
  "q.sense": ["Hvilken betydning har «{0}» i sætningen?", "Which meaning does «{0}» have in this sentence?"],
  "type.1": ["Definition → ord", "Definition → word"], "type.2": ["Udfyld hullet", "Gap fill"], "type.3": ["Logisk relation", "Logical relation"],
  "type.4": ["Dansk → engelsk", "Danish → English"], "type.5": ["Hvilken betydning?", "Which meaning?"],
  "q.count": ["Spørgsmål {0} / {1}", "Question {0} / {1}"], "q.right": ["{0} rigtige", "{0} correct"],
  "q.next": ["Næste spørgsmål →", "Next question →"], "q.result": ["Se resultat", "See result"], "q.optsAria": ["Svarmuligheder", "Answer options"],
  "fb.ok": ["Rigtigt!", "Correct!"], "fb.bad": ["Ikke helt – det rigtige svar er: {0}", "Not quite – the correct answer is: {0}"],
  "ex.key": ["Officiel rettenøgle: {0} ({1}, L3 hul {2}).", "Official answer key: {0} ({1}, L3 gap {2})."],
  "ex.relation": ["Relation: ", "Relation: "], "ex.wo": ["Ordstilling: ", "Word order: "],
  "res.retry": ["Prøv fejlene igen ({0})", "Retry mistakes ({0})"], "res.new": ["Ny test", "New test"], "res.back": ["Tilbage", "Back"],
  "res.review": ["Gennemgå fejlene", "Review your mistakes"], "res.your": ["Dit svar: ", "Your answer: "], "res.correct": [" · rigtigt: ", " · correct: "],
  "hist.none": ["Ingen tests endnu.", "No tests yet."], "hist.acc": ["Træfsikkerhed: ", "Accuracy: "],
  "hist.date": ["Dato", "Date"], "hist.scope": ["Ord", "Words"], "hist.score": ["Point", "Score"], "hist.tier": ["Pr. tier", "Per tier"],
  "hist.clear": ["Slet historik", "Clear history"], "hist.confirm": ["Slet testhistorik og statistik pr. ord?", "Clear test history and per-word statistics?"],
  "q.close": ["Afslut testen", "Quit the test"], "q.quit": ["Vil du afslutte testen? Dine svar i denne runde tæller ikke med i resultatet.", "Quit the test? Your answers in this round will not count in the results."],
  "q.note.right": ["Rigtigt svar", "Correct answer"], "q.note.yours": ["Dit svar", "Your answer"],
  "t.notenough": ["Der er ikke nok ord til en test med disse indstillinger.", "Not enough words for a test with these settings."],
  // overview
  "idx.title": ["PD3 ordforråd · læseforståelse", "PD3 vocabulary · reading"],
  "idx.intro": ["{0} ord fra {1} prøver (nov. 2022 – maj 2024). Tier 1: {2} forbinderord · Tier 2: {3} ord fra opgaverne · Tier 3: {4} ord fra teksterne.",
                "{0} words from {1} exams (Nov 2022 – May 2024). Tier 1: {2} connectors · Tier 2: {3} question words · Tier 3: {4} text words."],
  "idx.study.p": ["Alle ord med betydninger, eksempler, faste forbindelser og ordstilling. Søg, filtrér og print.", "Every word with meanings, examples, collocations and word order. Search, filter and print."],
  "idx.flash.p": ["Gentagelse med mellemrum. Starter med forbinderordene i Tier 1.", "Spaced repetition. Starts with the Tier 1 connectors."],
  "idx.test.h": ["Test · 10 spørgsmål", "Test · 10 questions"],
  "idx.test.p": ["Opgavetyper som til prøven – også de rigtige huller fra Læseforståelse 3.", "Question types like the exam – including the real Læseforståelse 3 gaps."],
  "idx.progress": ["Dit fremskridt", "Your progress"], "idx.groups": ["Grupper", "Groups"], "idx.sources": ["Kilder", "Sources"],
  "idx.tests": ["Tests", "Tests"], "idx.last": [" · seneste {0}/{1}", " · last {0}/{1}"], "idx.none": [" · ingen endnu", " · none yet"],
  "brand": ["PD3 ordforråd", "PD3 vocabulary"],
  "d.class": ["Ordklasse", "Word class"], "d.gender": ["Køn", "Gender"],
  "d.construction": ["Konstruktion", "Construction"], "d.more": ["+ {0} flere", "+ {0} more"],
  "d.consddo": ["Mønstre fra Den Danske Ordbog.", "Patterns from Den Danske Ordbog."],
  "d.partof": ["(præteritum participium af «{0}», DDO)", "(past participle of «{0}», DDO)"],
  "d.inflfrom": ["(DDO: opslaget «{0}»)", "(DDO: entry «{0}»)"],
  "ai.title": ["Skrevet af AI (Claude) til dette værktøj – ikke fra Den Danske Ordbog eller prøverne. Tjek i ordbogen.",
                "Written by AI (Claude) for this tool – not from Den Danske Ordbog or the exams. Check in the dictionary."],
  "ai.exam": ["fra prøven {0}", "from the {0} exam"],
  "lg.ai": ["skrevet af AI (Claude) til dette værktøj ud fra ordbogen og prøverne. Alt uden mærket er fra Den Danske Ordbog, prøverne eller Wiktionary.",
            "written by AI (Claude) for this tool, based on the dictionary and the exams. Everything without the tag is from Den Danske Ordbog, the exams or Wiktionary."],
  "lg.nogen": ["en person · en ting (i konstruktioner)", "a person · a thing (in constructions)"],
  "lg.saetning": ["at-sætning · hv-sætning (hvorfor, hvordan …) · at + infinitiv", "that-clause · wh-clause (why, how …) · to-infinitive"],
  "d.inflection": ["Bøjning", "Inflection"], "d.invariable": ["bøjes ikke", "does not inflect"],
  "d.sense": ["Betydning", "Meaning"], "d.senses": ["Betydninger", "Meanings"], "d.example": ["Eksempel", "Example"],
  "d.ddo": ["Den Danske Ordbog – ordret", "Den Danske Ordbog – verbatim"], "d.links": ["Slå op", "Look up"],
  "d.cite": ["Kilde: Den Danske Ordbog, opslaget «{0}», © Det Danske Sprog- og Litteraturselskab. Gengivet ordret til privat brug.",
             "Source: Den Danske Ordbog, entry «{0}», © Det Danske Sprog- og Litteraturselskab. Reproduced verbatim for private use."],
  "d.gender.en": ["fælleskøn (en)", "common gender (en)"], "d.gender.et": ["intetkøn (et)", "neuter (et)"],
  "d.wikt": ["Engelske ord (EN) fra Wiktionary, CC BY-SA 4.0.", "English words (EN) from Wiktionary, CC BY-SA 4.0."],
  "info.open": ["Hjælp og forkortelser", "Help and abbreviations"], "info.title": ["Hjælp", "Help"],
  "info.close": ["Luk", "Close"], "th.dark": ["Skift til mørk tilstand", "Switch to dark mode"], "th.light": ["Skift til lys tilstand", "Switch to light mode"], "info.how": ["Sådan virker det", "How it works"],
  "tab.learn.s": ["Flashcards: se ordet, vend kortet", "Flashcards: see the word, flip the card"],
  "tab.test.s": ["10 spørgsmål som til prøven", "10 exam-style questions"],
  "pick.title": ["Hvilke ord?", "Which words?"], "pick.count": ["{0} ord valgt", "{0} words selected"],
  "pick.all": ["Alle", "All"], "pick.t1": ["Forbinderord", "Connectors"], "pick.t2": ["Ord fra opgaverne", "Question words"],
  "pick.t3": ["Ord fra teksterne", "Text words"], "pick.groups": ["Vælg grupper", "Choose groups"],
  "pick.none": ["Vælg mindst én gruppe ovenfor.", "Pick at least one group above."], "pick.ngroups": ["{0} grupper", "{0} groups"],
  "sum": ["{0}/{1} kan du · {2} skal gentages", "{0}/{1} known · {2} due"],
  "fl.more": ["Indstillinger og backup", "Settings and backup"],
  "t.start": ["Start test · 10 spørgsmål", "Start test · 10 questions"],
  // legend of shorthands
  "lg.title": ["Forkortelser", "Abbreviations"],
  "lg.L1": ["Læseforståelse 1 · find oplysninger i korte tekster (15 spørgsmål)", "Reading 1 · find information in short texts (15 questions)"],
  "lg.L2A": ["Læseforståelse 2A · multiple choice om en længere tekst (3 spørgsmål)", "Reading 2A · multiple choice on a longer text (3 questions)"],
  "lg.L2B": ["Læseforståelse 2B · sæt 5 sætninger tilbage i teksten (7 muligheder)", "Reading 2B · put 5 sentences back into the text (7 options)"],
  "lg.L3": ["Læseforståelse 3 · vælg det rigtige ord i 8 huller (4 muligheder)", "Reading 3 · choose the right word for 8 gaps (4 options)"],
  "lg.T1": ["forbinderord (fordi, derfor, dog …)", "connectors (because, therefore, however …)"],
  "lg.T2": ["ord fra spørgsmål, svarmuligheder og L3-huller", "words from questions, answer options and L3 gaps"],
  "lg.T3": ["hyppige ord i læseteksterne", "frequent words in the reading texts"],
  "lg.freq": ["antal prøver ordet står i · antal gange i alt", "number of exams the word appears in · total occurrences"],
  "idx.open": ["Åbn", "Open"],
  "idx.doctitle": ["I dag · PD3", "Today · PD3"], "idx.h1": ["I dag", "Today"],
  "idx.lead": ["Fire områder. Start med det, der er markeret »I dag« – det er længst siden, du har øvet det.", "Four areas. Start with the one marked “Today” – it is the one you practised longest ago."],
  "idx.cd.h": ["Dage til prøven", "Days to the exam"], "idx.cd.written": ["Skriftlig prøve", "Written exam"], "idx.cd.oral": ["Mundtlig prøve", "Oral exam"],
  "idx.cd.unit": ["dage", "days"], "idx.cd.unit1": ["dag", "day"], "idx.cd.today": ["I dag", "Today"],
  "idx.cd.past": ["Datoen er passeret", "The date has passed"], "idx.cd.none": ["Dato ikke sat", "Date not set"],
  "idx.cd.edit": ["Ret datoer", "Edit dates"], "idx.cd.save": ["Gem", "Save"], "idx.cd.cancel": ["Annullér", "Cancel"],
  "idx.cd.hint": ["Gemmes kun i denne browser. Tøm et felt for at fjerne datoen.", "Saved only in this browser. Empty a field to remove the date."],
  "idx.seen.on": ["Sidst øvet: {0}", "Last practised: {0}"], "idx.seen.never": ["Sidst øvet: aldrig", "Last practised: never"],
  "idx.mark": ["I dag", "Today"], "idx.mark.t": ["Det er længst siden, du har øvet her – start her i dag.", "You practised here longest ago – start here today."],
  "idx.go.oral": ["Øv mundtlig", "Practise oral"], "idx.go.pres": ["Delprøve 1: præsentation", "Part 1: presentation"], "idx.go.ord": ["Gentag i Guidet læring", "Review words"], "idx.newtab": [" (åbner i en ny fane)", " (opens in a new tab)"],
  "idx.skriv.count": ["Tæller, når du åbner en træner herfra.", "Counts when you open a drill from here."],
  // the ring of Ord & Fraser on I dag; the counts and the line show both languages
  "idx.ring.h": ["Ord & Fraser", "Words & phrases"], "idx.ring.go": ["Øv nu", "Practise now"],
  "idx.ring.known": ["Kan udenad", "Known by heart"], "idx.ring.started": ["I gang", "In progress"], "idx.ring.left": ["Mangler", "Not started"],
  "idx.ring.line": ["Dagens ord: {0} nye, {1} til gentagelse", "Today's words: {0} new, {1} to review"],
  "idx.ring.line1": ["Dagens ord: {0} ny, {1} til gentagelse", "Today's words: {0} new, {1} to review"],
  "idx.ring.aria": ["{0} % – du kan {1} af {2} ord og fraser udenad", "{0} % – you know {1} of {2} words and phrases by heart"],
  "idx.klip.h": ["Klippekort {0}: {1} af 10 klip", "Punch card {0}: {1} of 10"],
  "idx.klip.sub": ["Et klip for hver dag, du øver.", "One punch for each day you practise."],
  "idx.klip.aria.done": ["Klippekort {0}: {1} af 10 klip. Du har klip for i dag.", "Punch card {0}: {1} of 10. Today is punched."],
  "idx.klip.aria.open": ["Klippekort {0}: {1} af 10 klip. Dagens klip mangler.", "Punch card {0}: {1} of 10. Today is not punched yet."],
  "idx.more": ["Flere sider", "More pages"],
  // find bar (find.js)
  "fd.ph": ["fx fordi, blandt andet, medføre …", "e.g. fordi, blandt andet, medføre …"], "fd.close": ["Luk søgningen", "Close the search"],
  "fd.count": ["{0} ord i Guidet læring · {1} på studiearket", "{0} words in Assisted learning · {1} on the study sheet"],
  "fd.site": ["Studiearket", "Study sheet"], "fd.al": ["Åbn i Guidet læring", "Open in Assisted learning"], "fd.more": ["Forklar mere", "Explain more"], "fd.with": ["Med:", "Used with:"],
  "fd.notal": ["ikke i Guidet læring", "not in Assisted learning"], "fd.notsite": ["ikke i studiearket", "not on the study sheet"],
  "fd.p1": ["Forbinderord", "Connectors"], "fd.p2": ["Ord fra prøven", "Exam words"], "fd.p3": ["Andre nyttige ord", "Other useful words"],
  "fd.none": ["“{0}” findes ikke i nogen af listerne.", "“{0}” isn't in either list."], "fd.near": ["Mente du:", "Did you mean:"],
  "fd.ddo": ["Slå “{0}” op på ordnet.dk ↗", "Look up “{0}” on ordnet.dk ↗"],
  "fd.viaen": ["fundet via den engelske betydning", "matched on the English meaning"], "fd.viaform": ["fundet via bøjningsformen “{0}”", "matched on the form “{0}”"],
  "idx.t1": ["Tier 1 · forbinderord", "Tier 1 · connectors"], "idx.t2": ["Tier 2 · ord fra opgaverne", "Tier 2 · question words"], "idx.t3": ["Tier 3 · ord fra teksterne", "Tier 3 · text words"],
};
let LANG = (() => { try { return localStorage.getItem("pd3.lang") === "en" ? "en" : "da"; } catch (e) { return "da"; } })();
function t(key, ...args) {
  const e = I18N[key];
  let s = e ? e[LANG === "en" ? 1 : 0] : key;
  args.forEach((a, i) => { s = s.split(`{${i}}`).join(String(a)); });
  return s;
}
/** translate static markup: data-i18n (text), data-i18n-ph (placeholder), data-i18n-aria (aria-label) */
function applyI18n(root = document) {
  applyTexts(root);
  const nav = document.querySelector(".nav");
  if (nav && !document.querySelector(".langbtn")) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "langbtn"; b.lang = LANG === "en" ? "da" : "en";
    b.textContent = t("lang.button"); b.title = t("lang.title");
    b.addEventListener("click", flipLang);
    const theme = document.createElement("button");
    theme.type = "button"; theme.className = "iconbtn themebtn";
    theme.addEventListener("click", () => {
      const to = isDark() ? "light" : "dark";
      document.documentElement.dataset.theme = to;
      try { localStorage.setItem("pd3.theme", to); } catch (e) { /* ignore */ }
      themeButton();
    });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", themeButton);
    (nav.closest(".topbar-in") || nav).append(...infoDialog(), theme, b);
    themeButton();
  }
}
function applyTexts(root = document) {
  root.querySelectorAll("[data-i18n]").forEach(n => { n.textContent = t(n.dataset.i18n); });
  root.querySelectorAll("[data-i18n-ph]").forEach(n => { n.placeholder = t(n.dataset.i18nPh); });
  root.querySelectorAll("[data-i18n-aria]").forEach(n => { n.setAttribute("aria-label", t(n.dataset.i18nAria)); });
  document.documentElement.lang = LANG;
}

/** The language button swaps every interface text on screen instead of reloading, so filters, a flashcard round,
    a test or an open search stay exactly where they are. Texts are found by their wording in the other language;
    Danish or English content (lang="da" / lang="en") is left alone. */
function langPairs() {
  const pairs = Object.values(I18N).map(v => [v[0], v[1]]);           // [da, en]
  if (typeof PD3 !== "undefined") {
    for (const g of PD3.groups) pairs.push([g.name_da, g.name_en], [`${g.name_da} · ${g.name_en}`, `${g.name_en} · ${g.name_da}`],
      [`${g.name_da} – ${g.name_en}`, `${g.name_en} – ${g.name_da}`]);
    for (const w of PD3.words) if (w.word_order) pairs.push([w.word_order.note_da, w.word_order.note_en]);
    for (const [en, da] of Object.values((PD3.raw.coach || {}).groups || {})) pairs.push([da, en]);
  }
  return pairs;
}
function flipLang() {
  const to = LANG === "en" ? "da" : "en", [fi, ti] = to === "en" ? [0, 1] : [1, 0];
  const exact = new Map(), pats = [];
  for (const p of langPairs()) {
    const a = p[fi], b = p[ti];
    if (!a || !b || a === b || /<[a-z]/i.test(a)) continue;
    if (/\{\d\}/.test(a)) {
      const idx = [], re = a.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{(\d)\}/g, (_, i) => { idx.push(i); return "(.+?)"; });
      pats.push([new RegExp("^" + re + "$"), b, idx]);
    } else {
      exact.set(a.trim(), b.trim());
      exact.set(a.trim().replace(/:$/, ""), b.trim().replace(/:$/, ""));   // labels used without their colon ("Brug")
    }
  }
  const one = k => {
    if (exact.has(k)) return exact.get(k);
    for (const [re, b, idx] of pats) {
      const m = re.exec(k), v = {};
      if (m) { idx.forEach((i, j) => { v[i] = m[j + 1]; }); return b.replace(/\{(\d)\}/g, (_, i) => v[i] ?? ""); }
    }
    return null;
  };
  // whole text first; then without a leading symbol, a trailing arrow/colon or a "(Tier 1)" note;
  // then compounds part by part ("Årsag · Reason", "a — b")
  const bare = k => {
    const r = one(k);
    if (r != null) return r;
    const m = /^([^\p{L}\p{N}“"(]*)(.*?)((?:\s*\([^()]*\))?[\s:→←›…]*)$/u.exec(k);
    if (m && (m[1] || m[3]) && m[2]) { const x = one(m[2]); if (x != null) return m[1] + x + m[3]; }
    return null;
  };
  const tr = s => {
    const k = s.trim();
    if (!k) return null;
    let out = bare(k);
    for (const sep of [" · ", " — ", " – "]) {
      if (out != null || !k.includes(sep)) continue;
      const parts = k.split(sep), got = parts.map(x => bare(x.trim()) ?? x);
      if (got.some((x, i) => x !== parts[i])) out = got.join(sep);
    }
    return out == null ? null : s.replace(k, out);
  };
  const content = n => { const l = n.closest("[lang]"); return l && l !== document.documentElement; };
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    const el = n.parentElement;
    if (!el || el.closest("script, style") || content(el)) continue;
    const r = tr(n.nodeValue); if (r != null) n.nodeValue = r;
  }
  document.body.querySelectorAll("[title], [aria-label], [placeholder]").forEach(el => {
    if (content(el)) return;
    for (const a of ["title", "aria-label", "placeholder"]) { const v = el.getAttribute(a); const r = v && tr(v); if (r != null) el.setAttribute(a, r); }
  });
  const title = tr(document.title); if (title != null) document.title = title;
  LANG = to;
  try { localStorage.setItem("pd3.lang", to); } catch (e) { /* ignore */ }
  applyTexts();
  const b = document.querySelector(".langbtn");
  b.lang = to === "en" ? "da" : "en"; b.textContent = t("lang.button"); b.title = t("lang.title");
  themeButton();
}

// light / dark: follows the system until the button is used; the choice is kept in localStorage "pd3.theme" (shared with Guidet læring)
const isDark = () => document.documentElement.dataset.theme ? document.documentElement.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
function themeButton() {
  const b = document.querySelector(".themebtn"); if (!b) return;
  const dark = isDark(), label = t(dark ? "th.light" : "th.dark");
  b.title = label; b.setAttribute("aria-label", label);
  b.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${dark
    ? '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>'
    : '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'}</svg>`;
}

/** ⓘ button in the top bar that opens a help dialog: page-specific help (#infoExtra) + the abbreviations key */
function infoDialog() {
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "iconbtn"; btn.title = t("info.open"); btn.setAttribute("aria-label", t("info.open"));
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 11v6"/><circle cx="12" cy="7.5" r=".6" fill="currentColor"/></svg>';
  const dlg = document.createElement("dialog");
  dlg.className = "info"; dlg.setAttribute("aria-labelledby", "infoTitle");
  const head = document.createElement("div"); head.className = "ih";
  const h = document.createElement("h2"); h.id = "infoTitle"; h.textContent = t("info.title");
  const x = document.createElement("button"); x.type = "button"; x.className = "btn quiet"; x.textContent = t("info.close");
  x.addEventListener("click", () => dlg.close());
  head.append(h, x);
  const extra = document.createElement("div"); extra.id = "infoExtra";
  const lh = document.createElement("h3"); lh.textContent = t("lg.title");
  const dl = document.createElement("dl"); dl.className = "keylist";
  const rows = [["L1", "lg.L1"], ["L2A", "lg.L2A"], ["L2B", "lg.L2B"], ["L3", "lg.L3"],
                ["Tier 1", "lg.T1"], ["Tier 2", "lg.T2"], ["Tier 3", "lg.T3"], [LANG === "en" ? "4 exams · 52×" : "4 prøver · 52×", "lg.freq"],
                ["AI", "lg.ai"], ["nogen · noget", "lg.nogen"], ["at + sætning · hv + sætning · at + infinitiv", "lg.saetning"]];
  for (const [k, v] of rows) {
    const dt = document.createElement("dt"); dt.textContent = k;
    const dd = document.createElement("dd"); dd.textContent = t(v);
    dl.append(dt, dd);
  }
  const inner = document.createElement("div"); inner.className = "ib";   // full-size inner box, so only backdrop clicks hit the dialog itself
  inner.append(head, extra, lh, dl);
  dlg.append(inner);
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });   // click on the backdrop
  btn.addEventListener("click", () => dlg.showModal());
  document.body.append(dlg);
  return [btn];
}

/* Klippekort day helper (PD3-26). Key pd3.klip.v1 = {"v":1,"days":["YYYY-MM-DD", ...]}: local dates, unique, sorted, at most 20000, far above daily use for many years (oldest dropped; a punched hole must not be lost).
   Plain top-level functions, so they work even if PD3 below fails to start; they never throw. v > 1 is read but never written.
   Pages 27-31 and Guidet læring (PD3-30) must read and write this same key with these same rules. Not synced (sync.js has an allowlist). */
const KLIP_KEY = "pd3.klip.v1", KLIP_MAX = 20000;
const klipValid = d => {            // YYYY-MM-DD and a real calendar day
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const y = +d.slice(0, 4), m = +d.slice(5, 7), day = +d.slice(8, 10), b = new Date(y, m - 1, day);
  return b.getFullYear() === y && b.getMonth() === m - 1 && b.getDate() === day;
};
function klipRead() {
  try {
    const v = JSON.parse(localStorage.getItem(KLIP_KEY));
    if (!v || typeof v !== "object" || Array.isArray(v) || typeof v.v !== "number") return null;
    const days = Array.isArray(v.days) ? [...new Set(v.days.filter(klipValid))].sort() : null;
    if (v.v > 1) return { v: v.v, days: days || [], ok: true };              // a newer shape: read what can be read, never write
    return v.v === 1 && days ? { v: 1, days, ok: true } : null;
  } catch (e) { return null; }
}
function klipDays() { try { const r = klipRead(); return r ? r.days : []; } catch (e) { return []; } }
function klipDay(now = new Date()) {
  try {
    const p = n => String(n).padStart(2, "0");
    const day = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
    if (!klipValid(day)) return klipDays();
    const cur = klipRead();
    if (cur && cur.v > 1) return cur.days;                       // never write over a newer shape, whatever its days look like
    const days = cur ? cur.days : [];
    if (days.includes(day)) return days;
    const next = [...days, day].sort().slice(-KLIP_MAX);
    localStorage.setItem(KLIP_KEY, JSON.stringify({ v: 1, days: next }));
    return next;
  } catch (e) { return []; }
}

/* Shared helpers – data access, DOM building, entry rendering and safe storage. */
const PD3 = (() => {
  const raw = window.PD3_RAW || JSON.parse(document.getElementById("pd3-data").textContent);
  applyI18n();
  const words = raw.words;
  const groups = raw.groups;
  const byId = Object.fromEntries(words.map(w => [w.id, w]));
  const groupById = Object.fromEntries(groups.map(g => [g.id, g]));
  const PARTS = ["L1", "L2A", "L2B", "L3"];
  const EXAMS = raw.meta.exams;
  // group colours, one per group (cycled)
  const INKS = ["#ec6a3c", "#3b7bf6", "#7b5cf0", "#17a673", "#e0a100", "#e0457b", "#1aa3c4", "#8a6a4f",
                "#5b6cf0", "#62a01a", "#d65a2e", "#6b7280", "#b05fd8", "#2f9e8f", "#f08a24", "#4f7bb8"];
  groups.forEach((g, i) => { g.color = INKS[i % INKS.length]; });

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k === "style" && typeof v === "object") Object.assign(n.style, v);
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false)
      n.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return n;
  }
  const gstyle = id => groupById[id] ? `--g:${groupById[id].color}` : "";
  const groupName = id => groupById[id] ? (LANG === "en" ? `${groupById[id].name_en} · ${groupById[id].name_da}` : `${groupById[id].name_da} · ${groupById[id].name_en}`) : id;
  const displayLemma = w => w.display || w.lemma;
  const parts = w => PARTS.filter(p => (w.frequency.by_part || {})[p]);
  const freqText = w => w.frequency.total
    ? t(w.frequency.exams === 1 ? "freq.one" : "freq.many", w.frequency.exams, w.frequency.total) : t("freq.guide");

  /** "Tier 1 · L1 L3 · 4 exams · 52×" as quiet text */
  function metaLine(w, opts = {}) {
    const m = el("span", { class: "meta" }, el("span", { class: "badge t" + w.tier }, `Tier ${w.tier}`),
      ...parts(w).map(p => el("span", { class: "tag" }, p)),
      opts.freq !== false ? el("span", null, freqText(w)) : null);
    m.title = parts(w).map(p => `${p}: ${t("lg." + p)}`).join("\n");
    return m;
  }

  /** wrap the word (any of its forms) inside an example sentence in a highlight */
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function highlight(text, w) {
    const forms = (w.forms && w.forms.length ? w.forms : [w.lemma]).filter(Boolean).sort((a, b) => b.length - a.length);
    const re = new RegExp(`(^|[^\\wæøåÆØÅ])(${forms.map(f => esc(f).replace(/\s+/g, "\\s+")).join("|")})(?![\\wæøåÆØÅ])`, "i");
    const m = re.exec(text);
    if (!m) return [text];
    const i = m.index + m[1].length;
    return [text.slice(0, i), el("mark", { class: "hl" }, m[2]), text.slice(i + m[2].length)];
  }

  /** label + value row used inside an entry */
  const row = (label, ...val) => el("div", { class: "row" }, el("dt", null, label), el("dd", null, ...val));
  /** small tag on text written by AI for this tool (not copied from Den Danske Ordbog or the exams) */
  const ai = () => el("span", { class: "ai", title: t("ai.title") }, "AI");
  /** "Eksempel" label: the exam it is copied from, else an AI tag */
  const exLabel = (key, exam) => el("span", { class: "lbl" }, t(key), exam ? el("span", { class: "src" }, " · " + t("ai.exam", exam)) : ai());

  function senseItem(w, s, opts = {}) {
    const rel = [];
    if (s.collocations.length) rel.push(row([t("sense.use").replace(/: $/, ""), ai()], el("span", { lang: "da" }, s.collocations.join(" · "))));
    if (s.synonyms.length) rel.push(row([t("sense.syn").replace(/: $/, ""), ai()], el("span", { lang: "da" }, s.synonyms.join(", "))));
    if (s.antonyms.length) rel.push(row([t("sense.ant").replace(/: $/, ""), ai()], el("span", { lang: "da" }, s.antonyms.join(", "))));
    if (opts.showGroup && s.group !== w.primary_group) rel.push(row(t("sense.group").replace(/: $/, ""), groupName(s.group)));
    return el("li", { class: "sense" },
      el("p", { class: "def" }, el("span", { class: "da", lang: "da" }, s.da_definition),
        s.register === "neutral" ? null : el("span", { class: "reg" }, t("reg." + s.register)),
        el("span", { class: "en" }, s.en_definition, ai())),
      el("div", { class: "eg" }, exLabel("d.example", s.ex_exam),
        el("p", { class: "da", lang: "da" }, ...highlight(s.example_da, w)),
        el("p", { class: "en" }, s.example_en, s.ex_exam ? ai() : null)),
      rel.length ? el("dl", { class: "rel" }, ...rel) : null,
      s.verified ? null : el("p", { class: "flag" }, t("sense.unverified")));
  }
  function wordOrderNote(w) {
    if (!w.word_order) return null;
    const o = w.word_order;
    return el("div", { class: "note" },
      el("span", { class: "lbl" }, t("wo.title").trim(), ai()),
      el("p", { class: "da", lang: "da" }, o.note_da),
      el("p", { class: "en" }, o.note_en),
      o.example_da ? el("p", { class: "ex da", lang: "da" }, ...highlight(o.example_da, w)) : null,
      o.example_en ? el("p", { class: "en small" }, o.example_en) : null);
  }
  // word classes that never inflect (connectors, adverbs, prepositions, fixed expressions)
  const NOINFL = /^(adverbi|konjunktion|præposition|adverbiel|fast udtryk|infinitivforbindelse)/;
  /** bøjning row: DDO's endings plus the full forms */
  function inflection(d, w) {
    const from = d.infl_from ? el("span", { class: "soft small" }, " " + t(d.participle ? "d.partof" : "d.inflfrom", d.infl_from)) : null;
    if (d.forms && d.forms.length) return row(t("d.inflection"), el("span", { class: "forms", lang: "da" },
      ...d.forms.flatMap((fs, i) => [i ? el("span", { class: "fsep" }, "|") : null, ...fs.map(f => el("span", { class: "form" }, f))])),
      d.inflection ? el("span", { class: "soft small", lang: "da" }, " " + d.inflection) : null, from);
    if (d.inflection) return row(t("d.inflection"), el("span", { lang: "da" }, d.inflection), from);
    if (d.invariable || NOINFL.test(w.word_class)) return row(t("d.inflection"), el("span", { class: "soft" }, t("d.invariable")));
    return null;
  }
  /** DDO's valency notation, readable: NOGEN/NOGET/+SÆTNING as small caps, over_for → over for */
  function pattern(p) {
    return el("span", { class: "pat", lang: "da" }, ...p.replace(/_/g, " ").replace(/\s*\/\s*/g, " / ").replace(/\+/g, " + ")
      .split(/\b([A-ZÆØÅ]{3,})\b/).map((x, i) => i % 2 ? el("span", { class: "cap" }, x.toLowerCase()) : x));
  }
  /** what the word is used with: DDO's grammar patterns, else the note written from the exam sentences */
  function construction(w) {
    const g = (w.dict && w.dict.grammar) || [], items = g.length ? g.map(pattern) : (w.construction || []).map(x => el("span", { class: "pat", lang: "da" }, x));
    if (!items.length) return null;
    const li = x => el("li", null, x);
    return row(t("d.construction"), el("ul", { class: "cons" }, ...items.slice(0, 4).map(li)),
      items.length > 4 ? el("details", { class: "cons-more" }, el("summary", null, t("d.more", items.length - 4)), el("ul", { class: "cons" }, ...items.slice(4).map(li))) : null,
      g.length ? el("span", { class: "soft small" }, t("d.consddo")) : ai());
  }
  /** DDO's own numbered senses – only present in the private build */
  function ddoBlock(w) {
    const d = w.dict || {};
    if (!d.ddo_senses) return null;
    return el("section", { class: "ddo" },
      el("span", { class: "lbl" }, t("d.ddo")),
      el("ol", { class: "ddo-senses" }, ...d.ddo_senses.map(s => el("li", null,
        el("p", { class: "ddo-def", lang: "da" }, s.no ? el("b", null, s.no + ". ") : null, s.definition),
        s.examples.length ? el("p", { class: "ddo-ex small", lang: "da" }, s.examples.join(" · ")) : null,
        ...s.citations.map(c => el("blockquote", { lang: "da" }, c))))),
      el("p", { class: "cite" }, t("d.cite", d.ddo_head), " ", el("a", { href: d.ddo_url, target: "_blank", rel: "noopener" }, "ordnet.dk")));
  }
  /** full dictionary-style entry (used on the study sheet and on the back of flashcards) */
  function entry(w, opts = {}) {
    const d = w.dict || {};
    const facts = [row(t("d.class"), el("span", null, w.word_class)),
      d.gender ? row(t("d.gender"), el("span", { lang: "da" }, el("b", null, d.gender), " · " + t("d.gender." + d.gender))) : null,
      inflection(d, w), construction(w)].filter(Boolean);
    const link = (href, label) => el("a", { class: "btn quiet small", href, target: "_blank", rel: "noopener" }, label, " ↗");
    const node = el(opts.tag || "article", { class: "entry", id: opts.id || null, "data-id": w.id },
      el("header", { class: "hw" },
        el("div", { class: "hw-top" },
          d.gender ? el("span", { class: "gender", title: t("d.gender." + d.gender) }, d.gender) : null,
          el("span", { class: "lemma", lang: "da" }, displayLemma(w)),
          metaLine(w)),
        w.grammar ? el("div", { class: "hw-sub" }, el("span", { class: "gram", lang: "da" }, w.grammar)) : null,
        d.en ? el("p", { class: "en-head" }, el("span", { class: "lbl" }, "EN"), d.en.join(" · ")) : null,
        w.source === "guide" ? el("p", { class: "flag guide" }, t("entry.guide")) : null),
      facts.length ? el("dl", { class: "facts" }, ...facts) : null,
      el("div", { class: "blk" }, el("span", { class: "lbl" }, t(w.senses.length > 1 ? "d.senses" : "d.sense")),
        el("ol", { class: "senses" + (w.senses.length === 1 ? " single" : "") },
          ...w.senses.map(s => senseItem(w, s, { showGroup: w.groups.length > 1 })))),
      wordOrderNote(w),
      ddoBlock(w),
      el("div", { class: "links" }, el("span", { class: "lbl" }, t("d.links")),
        link(d.ddo_url, "Den Danske Ordbog"), link(d.ordbogen_url, "ordbogen.com"),
        d.en_url ? link(d.en_url, "Wiktionary") : null));
    if (opts.exam !== false && w.exam_sentences.length) {
      node.append(el("details", { class: "fromexam" }, el("summary", null, t("entry.fromexam")),
        el("ul", null, ...w.exam_sentences.map(s => el("li", { lang: "da" },
          ...highlight(s.text, w), " ", el("span", { class: "meta" }, `${s.exam} · ${s.part} ${s.location}`))))));
    }
    return node;
  }

  const store = {
    get(key, fallback) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } },
    set(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; } },
    del(key) { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } },
  };
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const priority = (a, b) => a.tier - b.tier || b.frequency.weighted_question_score - a.frequency.weighted_question_score
    || b.frequency.exams - a.frequency.exams || b.frequency.total - a.frequency.total || a.lemma.localeCompare(b.lemma, "da");

  return { raw, words, groups, byId, groupById, PARTS, EXAMS, el, gstyle, groupName, displayLemma, parts, freqText,
           metaLine, highlight, ai, senseItem, wordOrderNote, entry, store, shuffle, priority, klipDay, klipDays };
})();

/* "Find ord" in the top bar: a search bar that slides open under it on every page, so the page you're on stays put.
   Searches the study sheet's words and Guidet læring's deck (PD3.raw.coach, embedded by render.py); the same
   matching as the finder inside assisted-learning.html (forms, stems, abbreviations, English, close spellings). */
(() => {
  const nav = document.querySelector('.nav a[href$="#find"]');
  if (!nav || document.getElementById("findbar")) return;
  const { el } = PD3;
  const coach = PD3.raw.coach || { cards: [], groups: {} };
  const GROUPS = coach.groups;

  const norm = s => String(s).normalize("NFC").toLowerCase().replace(/[.,!?;:"«»()…]/g, " ").replace(/\s+/g, " ").trim();
  const fold = s => norm(s).replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").replace(/aa/g, "a");
  function variants(word) {
    const base = norm(word.replace(/\(.*?\)/g, ""));
    const out = [norm(word), base, ...[...word.matchAll(/\((.*?)\)/g)].map(m => norm(m[1]))];
    base.split(/\s*\/\s*/).forEach(p => out.push(p.trim()));
    out.slice().forEach(v => { for (const a of ["at ", "en ", "et "]) if (v.startsWith(a)) out.push(v.slice(a.length)); });
    return [...new Set(out.filter(Boolean))];
  }
  function lev(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  const ABBR = { "bl a": "blandt andet", "fx": "for eksempel", "f eks": "for eksempel", "dvs": "det vil sige", "mht": "med hensyn til",
    "pga": "på grund af", "ift": "i forhold til", "osv": "og så videre", "evt": "eventuelt", "ca": "cirka", "iflg": "ifølge", "vha": "ved hjælp af" };
  function stems(f) {
    const out = new Set([f]);
    for (const end of ["ede", "ende", "erne", "ene", "er", "en", "et", "ne", "de", "te", "r", "e", "s"])
      if (f.endsWith(end) && f.length - end.length >= 3) { const b = f.slice(0, -end.length); out.add(b); out.add(b + "e"); }
    return out;
  }

  // one entry per Danish word, merging Guidet læring's deck and the study sheet
  const INDEX = (() => {
    const idx = new Map();
    const get = key => { if (!idx.has(key)) idx.set(key, { key, word: null, meaning: "", card: null, site: null, forms: new Set(), en: "" }); return idx.get(key); };
    for (const [id, word, meaning, group, wtype, prep] of coach.cards) {
      const e = get(fold(word)); e.word = word; e.card = { id, word, group, wtype, prep }; e.meaning = meaning; e.en += " " + meaning;
      variants(word).forEach(v => e.forms.add(v));
    }
    for (const w of PD3.words) {
      const k = fold(w.display || w.lemma);
      const hit = [...idx.values()].find(e => e.card && [...e.forms].some(f => fold(f) === k));
      const e = hit || get(k);
      e.site = w; e.word = e.word || w.display || w.lemma;
      e.en += " " + w.senses.map(s => s.en_definition || "").join(" ");
      if (!e.meaning) e.meaning = (w.senses[0]?.en_definition || "").replace(/\s+[–-]\s+.*$/, "");
      [w.display, w.lemma, ...(w.forms || [])].filter(Boolean).forEach(v => e.forms.add(norm(v)));
    }
    return [...idx.values()];
  })();
  function search(q) {
    q = ABBR[norm(q).replace(/\.$/, "")] || q;
    const f = fold(q);
    if (!f) return [];
    const fs = stems(f), out = [];
    for (const e of INDEX) {
      let best = null;
      for (const v of e.forms) {
        const fv = fold(v);
        const sc = fv === f ? 0 : fv.startsWith(f) ? 1 : fs.has(fv) ? 1.5 : (f.length >= 3 && fv.includes(f)) ? 2 : null;
        if (sc !== null && (!best || sc < best.sc)) best = { sc, form: v };
      }
      if (!best && f.length >= 3 && new RegExp(`\\b${f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(fold(e.en))) best = { sc: 3, en: true };
      if (best) out.push({ e, ...best });
    }
    return out.sort((a, b) => a.sc - b.sc || a.e.word.length - b.e.word.length).slice(0, 12);
  }
  const near = q => {
    const f = fold(q);
    return INDEX.map(e => ({ e, d: Math.min(...[...e.forms].map(v => lev(fold(v), f))) }))
      .filter(x => x.d <= Math.max(2, Math.floor(f.length / 3))).sort((a, b) => a.d - b.d).slice(0, 6).map(x => x.e);
  };

  // the study sheet's full entry, in a dialog over the page
  let dlg;
  function explain(w) {
    if (!dlg) {
      dlg = el("dialog", { class: "info fentry", "aria-label": t("nav.find") });
      dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
      document.body.append(dlg);
    }
    dlg.replaceChildren(el("div", { class: "ib" },
      el("div", { class: "ih" }, el("span"), el("button", { type: "button", class: "btn quiet", onclick: () => dlg.close() }, t("info.close"))),
      PD3.entry(w)));
    dlg.showModal();
  }
  const prio = g => (GROUPS[g] || [])[2] || 3;
  const gname = g => GROUPS[g] ? GROUPS[g][LANG === "en" ? 0 : 1] : g;
  function hitCard(x) {
    const e = x.e, c = e.card, w = e.site;
    const via = x.en ? t("fd.viaen") : (x.form && fold(x.form) !== fold(e.word) && x.sc === 0) ? t("fd.viaform", x.form) : "";
    const sg = w ? (w.groups || [w.primary_group]).map(id => PD3.groupById[id]).filter(Boolean) : [];
    const gl = g => el("span", { class: "gname" }, LANG === "en" ? g.name_en : g.name_da, " ", el("small", null, "· " + (LANG === "en" ? g.name_da : g.name_en)));
    return el("div", { class: "sheet hit" },
      el("div", { class: "fhead" }, el("span", { class: "big", lang: "da" }, e.word),
        c && c.wtype ? el("span", { class: "tag" }, c.wtype) : w ? el("span", { class: "tag" }, w.word_class || "") : null),
      e.meaning ? el("div", { class: "meaning" }, e.meaning) : null,
      c && c.prep ? el("div", { class: "prepline" }, t("fd.with") + " ", el("b", { lang: "da" }, c.prep)) : null,
      via ? el("div", { class: "via" }, via) : null,
      el("div", { class: "cats" },
        el("div", { class: "cat" }, el("span", { class: "src" }, t("nav.assisted")),
          ...(c ? [el("span", { class: "badge t" + prio(c.group) }, t("fd.p" + prio(c.group))),
            el("span", { class: "gname" }, gname(c.group), " ", el("small", null, "· " + (GROUPS[c.group] ? GROUPS[c.group][LANG === "en" ? 1 : 0] : "")))]
            : [el("span", { class: "soft" }, t("fd.notal"))])),
        el("div", { class: "cat" }, el("span", { class: "src" }, t("fd.site")),
          ...(sg.length ? sg.flatMap((g, i) => [i ? el("span", { class: "soft" }, "+") : null, gl(g)]) : [el("span", { class: "soft" }, t("fd.notsite"))]))),
      (w || c) ? el("div", { class: "frow" },
        w ? el("button", { type: "button", class: "btn", onclick: () => explain(w) }, "📖 " + t("fd.more")) : null,
        c ? el("a", { class: "btn quiet", href: "assisted-learning.html#find=" + encodeURIComponent(e.word) }, t("fd.al") + " →") : null) : null);
  }

  // the bar itself, right under the top bar
  const X = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  const LOUPE = '<svg class="ficon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
  const bar = el("div", { class: "findbar", id: "findbar", inert: true });
  bar.innerHTML = `<div class="findbar-in"><div class="wrap fwrap"><div class="finder">${LOUPE}
    <input id="fq" type="search" lang="da" autocomplete="off" spellcheck="false" enterkeyhint="search">
    <button type="button" class="fx" id="fqClose">${X}</button></div>
    <div class="fsub"><div class="letters">${["æ", "ø", "å"].map(l => `<button type="button" data-l="${l}">${l}</button>`).join("")}</div><p class="soft small" id="fmeta"></p></div>
    <div class="hits" id="hits" aria-live="polite"></div></div></div>`;
  document.querySelector(".topbar").after(bar);
  const input = bar.querySelector("#fq"), hits = bar.querySelector("#hits"), x = bar.querySelector("#fqClose");
  input.placeholder = t("fd.ph"); input.setAttribute("aria-label", t("nav.find"));
  x.title = t("fd.close"); x.setAttribute("aria-label", t("fd.close"));
  bar.querySelector("#fmeta").textContent = t("fd.count", coach.cards.length, PD3.words.length);
  nav.setAttribute("role", "button"); nav.setAttribute("aria-controls", "findbar"); nav.setAttribute("aria-expanded", "false");

  function draw() {
    const q = input.value.trim();
    if (!q) { hits.replaceChildren(); return; }
    const found = search(q);
    if (found.length) { hits.replaceChildren(...found.map(hitCard)); return; }
    const n = near(q);
    hits.replaceChildren(
      el("div", { class: "sheet hit" }, el("b", null, t("fd.none", q)),
        n.length > 1 ? el("div", { class: "frow" }, el("span", { class: "soft" }, t("fd.near")),
          ...n.map(e => el("button", { type: "button", class: "fchip", lang: "da", onclick: () => { input.value = e.word; draw(); input.focus(); } }, e.word))) : null,
        el("p", { class: "small", style: { marginTop: "12px" } },
          el("a", { href: "https://ordnet.dk/ddo/ordbog?query=" + encodeURIComponent(q), target: "_blank", rel: "noopener" }, t("fd.ddo", q)))),
      ...(n.length ? [el("span", { class: "lbl" }, t("fd.near")), hitCard({ e: n[0] })] : []));
  }
  let timer;
  function open() {
    clearTimeout(timer);
    bar.inert = false; bar.classList.add("open"); nav.setAttribute("aria-expanded", "true");
    input.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
    draw();
  }
  function close() {
    if (!bar.classList.contains("open")) return;
    bar.classList.remove("open"); nav.setAttribute("aria-expanded", "false");
    nav.focus({ preventScroll: true });
    timer = setTimeout(() => { bar.inert = true; input.value = ""; hits.replaceChildren(); }, 420);   // after the closing animation
  }
  nav.addEventListener("click", e => { e.preventDefault(); bar.classList.contains("open") ? close() : open(); });
  x.addEventListener("click", close);
  input.addEventListener("input", draw);
  // Esc closes; keys typed here never reach the page's own shortcuts (flashcards use Space, 1–4 …)
  bar.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); close(); } });
  bar.querySelectorAll("[data-l]").forEach(b => b.addEventListener("click", () => {
    const p = input.selectionStart ?? input.value.length;
    input.value = input.value.slice(0, p) + b.dataset.l + input.value.slice(input.selectionEnd ?? p);
    input.focus(); input.setSelectionRange(p + 1, p + 1); draw();
  }));
})();

/* Sync progress between devices (PD3-11). A sync code links a phone and a Mac; the pd3-sync Lambda keeps one merged snapshot per code.
   Design: every synced key is split into entries id → [stamp, value]; the server merges entry by entry (see sync/README.md).

   ALLOWLIST RULE: this file only calls localStorage.getItem / setItem with a key from KEYS or STATE_KEY. It never calls
   localStorage.key(), .length, .clear() or removeItem on a progress key, and never iterates storage. Theme, language, the site's
   view state and every other key (mbp.* of Medborgerskabsprøven) are never read or changed.
   Every storage access is in try/catch. With SYNC_URL empty (or a file:// page) this file defines PD3Sync.enabled() = false and does nothing else. */
(() => {
  "use strict";
  // The Lambda function URL (see sync/README.md, "Connect the site"). Empty = sync is off and its UI is hidden.
  const SYNC_URL = "https://qrjy4yndrawnhkkxt7xsn2v5oq0qnosc.lambda-url.eu-north-1.on.aws/";
  const hook = window.PD3_SYNC_URL;       // test hook: only a local http address replaces SYNC_URL
  const URL_ = typeof hook === "string" && (hook.startsWith("http://127.0.0.1:") || hook.startsWith("http://localhost:")) ? hook : SYNC_URL;
  const STATE_KEY = "pd3.sync.v1", RELOAD_KEY = "pd3.sync.reloaded";
  const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{16}$/;

  const storageOk = () => { try { localStorage.getItem(STATE_KEY); return true; } catch (e) { return false; } };
  if (URL_ === "" || !/^https?:$/.test(location.protocol) || !storageOk()) { window.PD3Sync = { enabled: () => false }; return; }

  const KEYS = {
    "pd3.oral.v1":             { codec: "oral",  rules: { "*": ["log", "ratings"] }, resets: [], caps: {} },
    "pd3-oral-vocab:known:v1": { codec: "known", rules: { "*": ["lww", "bool"] }, resets: [], caps: {} },
    "pd3.oral.en":             { codec: "raw",   rules: { "_": ["lww", "string"] }, resets: [], caps: {} },
    "pd3-oral:lytforst:v1":    { codec: "raw",   rules: { "_": ["lww", "string"] }, resets: [], caps: {} },
    "pd3-oral-vocab:cloze:v1": { codec: "raw",   rules: { "_": ["lww", "string"] }, resets: [], caps: {} },
    "pd3.oral.samtale.read":   { codec: "raw",   rules: { "_": ["lww", "string"] }, resets: [], caps: {} },
    "pd3-oral:lyt:v1":         { codec: "raw",   rules: { "_": ["lww", "string"] }, resets: [], caps: {} },
    "pd3.pres.v1":  { codec: "pres",  rules: { "doc": ["lww", "presdoc"], "round": ["lww", "objectOrNull"], "draft": ["lww", "stringOrNull"],
                                               "sec": ["lww", "number"], "m:": ["lww", "mark"], "d:": ["keep", "true"] }, resets: [], caps: { "d:": 60 } },
    "pd3.flash.v1": { codec: "flash", rules: { "c:": ["most", "object"], "settings": ["lww", "object"] }, resets: ["c:"], caps: {} },
    "pd3.test.v1":  { codec: "test",  rules: { "h:": ["keep", "history"], "w:": ["most", "object"] }, resets: ["h:", "w:"], caps: { "h:": 100 } },
    "pd3.idag.v1":  { codec: "idag",  rules: { "written": ["lww", "isoOrNull"], "oral": ["lww", "isoOrNull"], "s:": ["keep", "true"] }, resets: [], caps: { "s:": 100 } },
    // Ord & Fraser (PD3-19): one entry per word
    "pd3-ord:progress:v1": { codec: "ord", rules: { "i:": ["ord", "object"] }, resets: [], caps: {} },
    // Guidet læring (the page is built in the data project): its 14 keys
    "pd3-assisted-learning:progress:v1":     { codec: "gcards", rules: { "c:": ["srs", "object"] }, resets: [], caps: {} },
    "pd3-assisted-learning:groups":          { codec: "raw",    rules: { "_": ["lww", "string"] }, resets: [], caps: {} },
    "pd3-assisted-learning:homeview":        { codec: "raw",    rules: { "_": ["lww", "string"] }, resets: [], caps: {} },
    "pd3-assisted-learning:fcdir":           { codec: "raw",    rules: { "_": ["lww", "string"] }, resets: [], caps: {} },
    "pd3-assisted-learning:fcmode":          { codec: "raw",    rules: { "_": ["lww", "string"] }, resets: [], caps: {} },
    "pd3-assisted-learning:fcbatch:v1":      { codec: "gbatch", rules: { "s:": ["fcb", "object"] }, resets: [], caps: {} },
    "pd3-assisted-learning:mine:v1":         { codec: "gmine",  rules: { "g:": ["lww", "groupOrNull"] }, resets: [], caps: {} },
    "pd3-assisted-learning:mine-presets:v1": { codec: "known",  rules: { "*": ["lww", "bool"] }, resets: [], caps: {} },
    "pd3-assisted-learning:grammar:v2":      { codec: "gtally", rules: { "t:": ["tally", "tally"] }, resets: [], caps: {} },
    "pd3-assisted-learning:logic:v1":        { codec: "gtally", rules: { "t:": ["tally", "tally"] }, resets: [], caps: {} },
    "pd3-assisted-learning:sort:v1":         { codec: "gsort",  rules: { "set": ["lww", "string"], "w:": ["tally", "tally"] }, resets: [], caps: {} },
    "pd3-assisted-learning:mock:v1":         { codec: "gmock",  rules: { "rows:": ["rows", "rows"], "used:": ["union", "strings"] }, resets: [], caps: {} },
    "pd3-assisted-learning:l2b:v1":          { codec: "gl2b",   rules: { "rows:": ["rows", "rows"], "used:": ["union", "strings"], "miss:": ["lww", "bool"], "trap:": ["max", "number"],
                                                                        "set:": ["bydate", "setres"], "last": ["lww", "row"] }, resets: [], caps: {} },
    "pd3-assisted-learning:tr:v1":           { codec: "gtr",    rules: { "t:": ["lww", "string"] }, resets: [], caps: {} },
  };
  const ORAL = ["pd3.oral.v1", "pd3-oral-vocab:known:v1", "pd3.oral.en", "pd3-oral:lytforst:v1", "pd3-oral-vocab:cloze:v1", "pd3.oral.samtale.read", "pd3-oral:lyt:v1"];
  const GUIDET = Object.keys(KEYS).filter(k => k.startsWith("pd3-assisted-learning:"));
  // keys each page reads into memory at load: a change to one of them needs a reload (or the note) before it shows
  const PAGE_KEYS = {
    "index.html": ["pd3.oral.v1", "pd3.flash.v1", "pd3.test.v1", "pd3.idag.v1", "pd3-ord:progress:v1", ...["progress:v1", "l2b:v1", "mock:v1"].map(k => "pd3-assisted-learning:" + k)], "mundtlig.html": ORAL,
    "praesentation.html": ["pd3.pres.v1"], "flashcards.html": ["pd3.flash.v1", "pd3.test.v1"], "study-sheet.html": [],
    // ord-fraser reads pd3-ord:progress:v1 from storage for every plan and answer, so a sync answer writes it straight in,
    // never reloads and never shows the note; the page repaints its start screen itself (PD3-19)
    "ord-fraser.html": [],
    "lektier.html": [], "lektier-laerer.html": [],     // they show no synced key
    "assisted-learning.html": GUIDET,
  };
  const PAGE = (location.pathname.split("/").pop() || "index.html").replace(/^([^.]+)$/, "$1.html");   // /assisted-learning is served too
  const PAGE_SET = new Set(PAGE_KEYS[PAGE] || Object.keys(KEYS));

  // ── small helpers ─────────────────────────────────────────────────────────────────────
  const isObj = x => x !== null && typeof x === "object" && !Array.isArray(x);
  const BADID = new Set(["__proto__", "constructor", "prototype"]);
  const isIso = s => {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = s.split("-").map(Number), dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  };
  const parse = raw => { try { return JSON.parse(raw); } catch (e) { return undefined; } };
  function stable(v) {
    if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
    if (v && typeof v === "object") return "{" + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
    return JSON.stringify(v);
  }
  function fnv(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0"); }
  const hash = v => fnv(stable(v));
  const HNULL = fnv("null"), HTRUE = fnv("true"), HFALSE = fnv("false");
  const clean = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const format = c => c.replace(/(.{4})(?=.)/g, "$1-");
  const getRaw = key => { try { return localStorage.getItem(key); } catch (e) { return null; } };
  const putRaw = (key, str) => { try { localStorage.setItem(key, str); return true; } catch (e) { return false; } };
  const nul = () => Object.create(null);

  const SHAPES = {
    string: v => typeof v === "string", bool: v => typeof v === "boolean",
    ratings: v => isObj(v) && Array.isArray(v.ratings), object: isObj, objectOrNull: v => v === null || isObj(v),
    stringOrNull: v => v === null || typeof v === "string", number: v => typeof v === "number" && isFinite(v),
    mark: v => v === null || v === "kan" || v === "ikke",
    presdoc: v => isObj(v) && typeof v.text === "string" && Array.isArray(v.chunks) && v.chunks.every(c => typeof c === "string"),
    true: v => v === true, history: (v, id) => isObj(v) && typeof v.ts === "number" && isFinite(v.ts) && id === "h:" + v.ts,
    isoOrNull: v => v === null || isIso(v),
    tally: v => Array.isArray(v) && v.length === 2 && v.every(n => typeof n === "number" && isFinite(n)),
    rows: v => Array.isArray(v) && v.every(r => Array.isArray(r) && typeof r[0] === "string"),
    row: v => Array.isArray(v) && typeof v[0] === "string",
    strings: v => Array.isArray(v) && v.every(x => typeof x === "string"),
    setres: v => Array.isArray(v) && typeof v[2] === "string",
    groupOrNull: (v, id) => v === null || (isObj(v) && id === "g:" + v.id && typeof v.name === "string" && Array.isArray(v.ids)),
  };
  /** the rule entry [rule, shape] of an id: exact, else the longest prefix ending in ":", else "*" */
  function ruleOf(key, id) {
    const rules = KEYS[key].rules;
    if (Object.prototype.hasOwnProperty.call(rules, id)) return rules[id];
    let best = "";
    for (const p of Object.keys(rules)) if (p.endsWith(":") && id.startsWith(p) && p.length > best.length) best = p;
    return best ? rules[best] : (rules["*"] || null);
  }
  const shapeOk = (key, id, v) => { const r = ruleOf(key, id); return !!r && SHAPES[r[1]](v, id); };

  // ── codecs: stored value ↔ entries ──────────────────────────────────────────────────────
  /** raw string → {id: value}, or null when the stored value does not parse or has the wrong shape (then the key is skipped) */
  function decode(key, raw) {
    const c = KEYS[key].codec, out = nul();
    if (raw === null) return out;
    if (c === "raw") { out._ = raw; return out; }
    const o = parse(raw);
    if (c[0] === "g") return decodeGuidet(key, c, o, out);
    if (c === "oral") {
      if (!isObj(o)) return null;
      for (const [id, v] of Object.entries(o)) {
        if (BADID.has(id) || !isObj(v) || !Array.isArray(v.ratings)) continue;
        out[id] = { ...v, ratings: v.ratings.filter(r => isObj(r) && typeof r.d === "string" && typeof r.r === "string").map(r => ({ d: r.d, r: r.r })) };
      }
    } else if (c === "ord") {
      if (!isObj(o) || (o.items !== undefined && !isObj(o.items))) return null;
      for (const [id, v] of Object.entries(o.items || {})) if (!BADID.has(id) && isObj(v)) out["i:" + id] = v;
    } else if (c === "known") {
      if (!Array.isArray(o)) return null;
      for (const id of o) if (typeof id === "string" && !BADID.has(id)) out[id] = true;
    } else if (c === "pres") {
      if (!isObj(o)) return null;
      if (typeof o.text === "string" && Array.isArray(o.chunks) && o.chunks.every(x => isObj(x) && typeof x.t === "string")) {
        out.doc = { text: o.text, chunks: o.chunks.map(x => x.t) };
        for (const x of o.chunks) out["m:" + x.t] = x.m === "kan" || x.m === "ikke" ? x.m : null;
      }
      out.round = isObj(o.round) ? o.round : null;
      out.draft = typeof o.draft === "string" ? o.draft : null;
      if (typeof o.sec === "number" && isFinite(o.sec)) out.sec = o.sec;
      if (Array.isArray(o.days)) for (const d of [...new Set(o.days.filter(isIso))].sort().slice(-60)) out["d:" + d] = true;
    } else if (c === "flash") {
      if (!isObj(o) || (o.cards !== undefined && !isObj(o.cards))) return null;
      for (const [id, v] of Object.entries(o.cards || {})) if (!BADID.has(id) && isObj(v)) out["c:" + id] = v;
      if (isObj(o.settings)) out.settings = o.settings;
    } else if (c === "test") {
      if (!isObj(o) || (o.history !== undefined && !Array.isArray(o.history)) || (o.words !== undefined && !isObj(o.words))) return null;
      const h = o.history || [];
      if (!h.every(x => isObj(x) && typeof x.ts === "number" && isFinite(x.ts))) return null;
      for (const x of h) out["h:" + x.ts] = x;
      for (const [id, v] of Object.entries(o.words || {})) if (!BADID.has(id) && isObj(v)) out["w:" + id] = v;
    } else if (c === "idag") {
      if (!isObj(o)) return null;
      out.written = isIso(o.written) ? o.written : null;
      out.oral = isIso(o.oral) ? o.oral : null;
      if (Array.isArray(o.skriv)) for (const d of [...new Set(o.skriv.filter(isIso))].sort().slice(-100)) out["s:" + d] = true;
    }
    return out;
  }
  // Guidet læring: one entry per card, group, score list and so on. Only well-formed parts become entries.
  function decodeGuidet(key, c, o, out) {
    if (!isObj(o)) return null;
    const put = (id, v) => { if (!BADID.has(id) && v !== undefined && shapeOk(key, id, v)) out[id] = v; };
    const each = (p, obj) => { if (isObj(obj)) for (const [k, v] of Object.entries(obj)) if (!BADID.has(k)) put(p + k, v); };
    if (c === "gcards") each("c:", o.cards);
    else if (c === "gbatch") each("s:", o);
    else if (c === "gmine") { if (Array.isArray(o.groups)) for (const g of o.groups) if (isObj(g) && typeof g.id === "string") put("g:" + g.id, g); }
    else if (c === "gtally") each("t:", o);
    else if (c === "gtr") each("t:", o);
    else if (c === "gsort") { put("set", o.set); each("w:", o.words); }
    else if (c === "gmock") { put("rows:scores", o.scores); each("rows:mine:", o.mine); put("used:used", o.used); put("used:mineUsed", o.mineUsed); }
    else if (c === "gl2b") { each("rows:", o.scores); put("used:seen", o.seen); if (Array.isArray(o.miss)) for (const m of o.miss) if (typeof m === "string") put("miss:" + m, true); each("trap:", o.traps); each("set:", o.sets); put("last", o.last); }
    return out;
  }
  /** the merged entries laid over what is stored: nothing local is removed, except a Mine ord group deleted on either device */
  function encodeGuidet(c, cur, ents) {
    if (!isObj(cur)) return null;
    const out = { ...cur };
    const sub = f => (out[f] = isObj(out[f]) ? { ...out[f] } : {});
    if (c === "gmine") {
      let groups = Array.isArray(cur.groups) ? cur.groups.slice() : [];
      for (const [id, v] of Object.entries(ents)) {
        const at = groups.findIndex(g => isObj(g) && "g:" + g.id === id);
        if (v === null) { if (at >= 0) groups.splice(at, 1); }
        else if (at >= 0) groups[at] = { ...groups[at], ...v };
        else groups.push(v);
      }
      // a ready-made word list (id mine_<time>_<n>) is made on each device by itself: same name, fold into one with the words of both
      const preset = g => isObj(g) && Array.isArray(g.ids) && /^mine_[a-z0-9]+_\d+$/.test(g.id) ? String(g.name).trim().toLowerCase() : null;
      const first = new Map();
      for (const g of groups.filter(preset).sort((a, b) => (a.id < b.id ? -1 : 1))) {
        const kept = first.get(preset(g));
        if (!kept) { first.set(preset(g), { ...g }); continue; }
        kept.ids = [...new Set([...kept.ids, ...g.ids])];
        for (const f of ["avoid", "level"]) if (!kept[f] && g[f]) kept[f] = g[f];
      }
      groups = groups.flatMap(g => !preset(g) ? [g] : first.get(preset(g)).id === g.id ? [first.get(preset(g))] : []);
      out.groups = groups;
      return JSON.stringify(out);
    }
    let cards, scores, mine, words, traps, sets;
    for (const [id, v] of Object.entries(ents)) {
      const rest = id.slice(id.indexOf(":") + 1);
      if (c === "gcards") { cards = cards || sub("cards"); cards[rest] = { ...(isObj(cards[rest]) ? cards[rest] : {}), ...v }; }
      else if (c === "gbatch" || c === "gtally" || c === "gtr") out[rest] = v;
      else if (id === "set" || id === "last") out[id] = v;
      else if (id.startsWith("miss:")) {
        const had = Array.isArray(out.miss) ? out.miss : [];
        out.miss = v ? (had.includes(rest) ? had : [...had, rest]) : had.filter(m => m !== rest);
      }
      else if (id.startsWith("w:")) (words = words || sub("words"))[rest] = v;
      else if (id.startsWith("trap:")) (traps = traps || sub("traps"))[rest] = v;
      else if (id.startsWith("set:")) (sets = sets || sub("sets"))[rest] = v;
      else if (id.startsWith("used:")) out[rest] = v;
      else if (c === "gmock" && id === "rows:scores") out.scores = v;
      else if (c === "gmock") (mine = mine || sub("mine"))[rest.slice("mine:".length)] = v;
      else (scores = scores || sub("scores"))[rest] = v;
    }
    return JSON.stringify(out);
  }
  const idsWith = (ents, p) => Object.keys(ents).filter(i => i.startsWith(p));
  /** merged entries {id: value} over the current stored value → new raw string, or null when there is nothing to write */
  function encode(key, raw, ents) {
    const c = KEYS[key].codec;
    if (!Object.keys(ents).length) return null;
    if (c === "raw") return typeof ents._ === "string" ? ents._ : null;
    let cur = raw === null ? (c === "known" ? [] : {}) : parse(raw);
    if (cur === undefined) return null;
    if (c[0] === "g") return encodeGuidet(c, cur, ents);
    let out;
    if (c === "oral") {
      if (!isObj(cur)) return null;
      out = { ...cur };
      for (const id of Object.keys(ents)) out[id] = ents[id];
    } else if (c === "ord") {
      if (!isObj(cur) || (cur.items !== undefined && !isObj(cur.items))) return null;
      const items = { ...(cur.items || {}) };
      for (const id of idsWith(ents, "i:")) items[id.slice(2)] = { ...(isObj(items[id.slice(2)]) ? items[id.slice(2)] : {}), ...ents[id] };
      out = { ...cur, v: 1, items };
    } else if (c === "known") {
      if (!Array.isArray(cur)) return null;
      out = Object.keys(ents).filter(i => ents[i] === true).sort();
    } else if (c === "pres") {
      if (!isObj(cur)) return null;
      out = { ...cur, v: 1 };
      if (ents.doc) { out.text = ents.doc.text; out.chunks = ents.doc.chunks.map(t => ({ t, m: ents["m:" + t] ?? null })); }
      for (const f of ["round", "draft", "sec"]) if (f in ents) out[f] = ents[f];
      const ds = idsWith(ents, "d:").map(i => i.slice(2)).sort().slice(-60);
      if (ds.length || "days" in cur) out.days = ds;
    } else if (c === "flash") {
      if (!isObj(cur)) return null;
      const cards = {};
      for (const id of idsWith(ents, "c:")) cards[id.slice(2)] = ents[id];
      out = { ...cur, cards };
      if (ents.settings) out.settings = ents.settings;
    } else if (c === "test") {
      if (!isObj(cur)) return null;
      const words = {};
      for (const id of idsWith(ents, "w:")) words[id.slice(2)] = ents[id];
      out = { ...cur, history: idsWith(ents, "h:").map(i => ents[i]).sort((a, b) => b.ts - a.ts).slice(0, 100), words };
    } else if (c === "idag") {
      if (!isObj(cur)) return null;
      out = { ...cur };
      for (const f of ["written", "oral"]) if (f in ents) out[f] = ents[f];
      const ds = idsWith(ents, "s:").map(i => i.slice(2)).sort().slice(-100);
      if (ds.length || "skriv" in cur) out.skriv = ds;
    }
    return JSON.stringify(out);
  }
  /** is the encoded value the same as what is stored (by content, not by key order)? */
  function same(key, raw, enc) {
    if (raw === null) return false;
    if (KEYS[key].codec === "raw") return raw === enc;
    const a = parse(raw), b = parse(enc);
    return a !== undefined && stable(a) === stable(b);
  }

  // ── state: pd3.sync.v1 = {code, last, doc}; shared by every tab, so always read fresh and written back at once ──
  function readSt() { try { const o = JSON.parse(localStorage.getItem(STATE_KEY)); return isObj(o) ? o : {}; } catch (e) { return {}; } }
  function writeSt(s) { try { localStorage.setItem(STATE_KEY, JSON.stringify(s)); return true; } catch (e) { return false; } }
  const connected = () => CODE_RE.test(readSt().code || "");
  function recOf(s, key) {
    const d = (s.doc = isObj(s.doc) ? s.doc : {});
    const r = (d[key] = isObj(d[key]) ? d[key] : {});
    if (!isObj(r.e)) r.e = {};
    if (!isObj(r.r)) r.r = {};
    return r;
  }
  const resetFor = (rec, id) => { let m = 0; for (const [p, t] of Object.entries(rec.r)) if (id.startsWith(p) && t > m) m = t; return m; };

  const scanned = new Map();           // key → raw string at this tab's last scan
  /** compare a key's stored value with the doc; stamp what changed. base = the baseline scan of create()/join() */
  function scanKey(s, key, base) {
    const raw = getRaw(key), had = !!(s.doc && s.doc[key]);
    if (!base && had && scanned.has(key) && scanned.get(key) === raw) return false;
    scanned.set(key, raw);
    const dec = decode(key, raw), rec = recOf(s, key);
    if (dec === null) return !had;
    const now = Date.now(), codec = KEYS[key].codec;
    // a device that was connected before Guidet læring or Ord & Fraser synced meets the key for the first time: a baseline, not a change
    if (!had && (GUIDET.includes(key) || codec === "ord")) base = true;
    let changed = !had;
    const take = (id, val) => {
      const h = hash(val), cur = rec.e[id];
      if (base) {
        if (val === null || (cur && cur[1] === h) || !shapeOk(key, id, val)) return;
        rec.e[id] = [["lww", "fcb", "ord"].includes(ruleOf(key, id)[0]) ? 0 : now, h, 1]; changed = true; return;
      }
      if (val === null && (!cur || cur[1] === HNULL)) return;
      if (cur && cur[1] === h) return;
      if (!shapeOk(key, id, val)) return;
      rec.e[id] = [Math.max(now, (cur ? cur[0] : 0) + 1, resetFor(rec, id) + 1), h, 1]; changed = true;
    };
    for (const id of Object.keys(dec)) take(id, dec[id]);
    if (codec === "known" && !base) for (const id of Object.keys(rec.e)) if (rec.e[id][1] === HTRUE && !(id in dec)) take(id, false);
    if (codec === "gl2b" && !base && raw !== null) for (const id of Object.keys(rec.e)) if (id.startsWith("miss:") && rec.e[id][1] === HTRUE && !(id in dec)) take(id, false);
    if (codec === "gmine" && !base && raw !== null) for (const id of Object.keys(rec.e)) if (rec.e[id][1] !== HNULL && !(id in dec)) take(id, null);
    return changed;
  }
  function scanAll(s) { let ch = false; for (const key of Object.keys(KEYS)) if (scanKey(s, key, false)) ch = true; return ch; }
  function baseline(s) { s.doc = {}; for (const key of Object.keys(KEYS)) scanKey(s, key, true); }

  /** the request body: unsent entries (all with full) plus every key's resets; values come from the stored values now */
  function buildBody(s, full) {
    const keys = {}, sent = {};
    for (const key of Object.keys(KEYS)) {
      const rec = s.doc && s.doc[key];
      if (!rec) continue;
      const dec = decode(key, getRaw(key)) || nul(), e = {}, sk = (sent[key] = {});
      for (const [id, ent] of Object.entries(rec.e)) {
        if (!full && !ent[2]) continue;
        let val;
        if (id in dec) val = hash(dec[id]) === ent[1] ? dec[id] : undefined;
        else if (ent[1] === HNULL) val = null;
        else if (ent[1] === HFALSE && (KEYS[key].codec === "known" || id.startsWith("miss:"))) val = false;
        if (val === undefined) { if (!(id in dec) && !full) ent[2] = 0; continue; }
        if (!shapeOk(key, id, val)) continue;
        e[id] = [ent[0], val]; sk[id] = ent[1];
      }
      keys[key] = { e, r: { ...rec.r } };
    }
    return { body: { v: 1, keys }, sent };
  }
  const countEntries = body => Object.values(body.keys).reduce((n, k) => n + Object.keys(k.e).length, 0);

  async function post(code, body, join, keepalive) {
    try {
      const res = await fetch(URL_ + (URL_.includes("?") ? "&" : "?") + "code=" + encodeURIComponent(code) + (join ? "&join=1" : ""),
        { method: "POST", body: JSON.stringify(body), keepalive: !!keepalive });
      if (res.status !== 200) return { status: res.status, data: null };
      const data = await res.json();
      if (!isObj(data) || data.v !== 1 || !isObj(data.keys)) return { status: 0, data: null };
      return { status: 200, data };
    } catch (e) { return null; }
  }

  // ── applying an answer ──────────────────────────────────────────────────────────────────
  let pending = nul();       // key → {raw, enc, ents, rs, src}: new values held back until he taps "Opdatér siden"
  let failed = false, interacted = false, dclAt = 0;
  const listeners = [];
  const notify = () => { for (const f of listeners) { try { f(); } catch (e) { /* a listener must not break sync */ } } };
  const recentReload = () => { try { return Date.now() - Number(sessionStorage.getItem(RELOAD_KEY)) < 15000; } catch (e) { return false; } };

  function cleanAnswer(key, node) {
    const ents = nul(), stamps = nul(), rs = {};
    if (isObj(node.e)) for (const [id, en] of Object.entries(node.e)) {
      if (BADID.has(id) || !Array.isArray(en) || typeof en[0] !== "number" || !isFinite(en[0]) || !shapeOk(key, id, en[1])) continue;
      ents[id] = en[1]; stamps[id] = en[0];
    }
    if (isObj(node.r)) for (const [p, t] of Object.entries(node.r)) if (KEYS[key].resets.includes(p) && typeof t === "number" && isFinite(t)) rs[p] = t;
    return { ents, stamps, rs };
  }
  function setDoc(rec, a) {
    rec.e = {};
    for (const id of Object.keys(a.ents)) rec.e[id] = [a.stamps[id], hash(a.ents[id]), 0];
    rec.r = { ...a.rs };
  }
  /** mode "force" (join, Opdatér siden): write every changed key now. Returns {reload, again}. */
  function applyAnswer(s, data, ctx) {
    const out = { reload: false, again: false }, held = {};
    for (const key of Object.keys(KEYS)) {
      const node = data.keys[key];
      if (!isObj(node)) continue;
      const rec = recOf(s, key), a = cleanAnswer(key, node);
      for (const [id, h] of Object.entries(ctx.sent[key] || {})) if (rec.e[id] && rec.e[id][1] === h) rec.e[id][2] = 0;
      const raw = getRaw(key);
      if (raw !== ctx.rawBefore[key]) { out.again = true; continue; }          // changed during the request: next round
      const enc = encode(key, raw, a.ents), changed = enc !== null && !same(key, raw, enc);
      if (!changed) { setDoc(rec, a); continue; }
      if (ctx.mode === "force" || !PAGE_SET.has(key)) { if (putRaw(key, enc)) setDoc(rec, a); continue; }
      held[key] = { raw, enc, a, rec };
    }
    for (const k of Object.keys(pending)) if (pending[k].src === "sync") delete pending[k];
    const hk = Object.keys(held);
    if (!hk.length) return out;
    const quick = ctx.open && performance.now() - dclAt < 4000 && !interacted && !recentReload();
    if (quick) {
      for (const k of hk) if (putRaw(k, held[k].enc)) setDoc(held[k].rec, held[k].a);
      try { sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch (e) { /* ignore */ }
      out.reload = true;
    } else {
      for (const k of hk) pending[k] = { raw: held[k].raw, enc: held[k].enc, a: held[k].a, src: "sync" };
    }
    return out;
  }

  // ── running a sync, one request at a time ───────────────────────────────────────────────
  let tail = Promise.resolve(), soon = null, timer = null;
  const exclusive = fn => { const p = tail.then(fn, fn); tail = p.then(() => {}, () => {}); return p; };
  const syncSoon = () => soon || (soon = exclusive(() => { soon = null; return doSync({}); }));
  const startTimer = () => { clearTimeout(timer); timer = setTimeout(() => { timer = null; syncSoon(); }, 10000); };

  async function doSync(opts) {
    try {
      if (!connected()) return false;
      let s = readSt();
      if (scanAll(s)) writeSt(s);
      const { body, sent } = buildBody(s, !!opts.full);
      writeSt(s);
      const rawBefore = {};
      for (const key of Object.keys(KEYS)) rawBefore[key] = getRaw(key);
      const code = s.code, res = await post(code, body, false, false);
      if (!res || res.status !== 200) { failed = true; notify(); return false; }
      s = readSt();
      if (s.code !== code) return false;
      const out = applyAnswer(s, res.data, { sent, rawBefore, mode: opts.mode, open: !!opts.open });
      s.last = Date.now();
      writeSt(s);
      failed = false;
      if (out.reload) { location.reload(); return true; }
      if (out.again) setTimeout(syncSoon, 2000);
      notify();
      return true;
    } catch (e) { failed = true; notify(); return false; }
  }
  const syncNow = () => exclusive(() => doSync({}));

  async function create() {
    return exclusive(async () => {
      if (!enabled()) return false;
      const bytes = new Uint8Array(16); crypto.getRandomValues(bytes);
      let code = ""; for (const b of bytes) code += ALPHABET[b % ALPHABET.length];
      const s = { code, last: 0, doc: {} };
      baseline(s);
      if (!writeSt(s)) return false;
      return doSync({ full: true });
    });
  }
  async function join(input) {
    const code = clean(input);
    if (!enabled()) return "error";
    if (!CODE_RE.test(code)) return "notfound";
    return exclusive(async () => {
      try {
        const s = { code, last: 0, doc: {} };
        baseline(s);
        const { body, sent } = buildBody(s, true), rawBefore = {};
        for (const key of Object.keys(KEYS)) rawBefore[key] = getRaw(key);
        const res = await post(code, body, true, false);
        if (!res) return "error";
        if (res.status === 404 || res.status === 400) return "notfound";
        if (res.status !== 200) return "error";
        applyAnswer(s, res.data, { sent, rawBefore, mode: "force", open: false });
        s.last = Date.now();
        if (!writeSt(s)) return "error";
        pending = nul(); failed = false; notify();
        return "ok";
      } catch (e) { return "error"; }
    });
  }
  function disconnect() {
    clearTimeout(timer);
    const s = readSt(); delete s.code; delete s.last; writeSt(s);
    pending = nul(); notify();
  }
  /** a reset of entries (Nulstil, Slet historik, Importér): older entries under the prefixes disappear everywhere */
  function reset(key, prefixes) {
    try {
      if (!KEYS[key] || !connected()) return;
      const s = readSt(), rec = recOf(s, key), now = Date.now();
      for (const p of prefixes) {
        if (!KEYS[key].resets.includes(p)) continue;
        rec.r[p] = now;
        for (const id of Object.keys(rec.e)) if (id.startsWith(p)) delete rec.e[id];
      }
      writeSt(s); scanned.delete(key); startTimer();
    } catch (e) { /* ignore */ }
  }

  // ── "Opdatér siden" ────────────────────────────────────────────────────────────────────
  async function applyPending() {
    const held = pending; pending = nul(); notify();
    const keys = Object.keys(held);
    if (keys.some(k => getRaw(k) !== held[k].raw)) {                // he practised since the note appeared: never write the stale values
      await exclusive(() => doSync({ mode: "force" }));
    } else {
      const s = readSt();
      for (const k of keys) if (held[k].enc !== null && held[k].enc !== undefined && putRaw(k, held[k].enc)) setDoc(recOf(s, k), held[k].a);
      writeSt(s);
    }
    location.reload();
  }
  const dismissPending = () => { pending = nul(); notify(); };

  // ── when it runs ─────────────────────────────────────────────────────────────────────
  function flush() {
    try {
      if (!connected()) return;
      const s = readSt();
      if (scanAll(s)) writeSt(s);
      const { body } = buildBody(s, false);
      writeSt(s);
      if (!countEntries(body)) return;
      const text = JSON.stringify(body);
      if (text.length > 60000) return;
      fetch(URL_ + (URL_.includes("?") ? "&" : "?") + "code=" + encodeURIComponent(s.code), { method: "POST", body: text, keepalive: true }).catch(() => {});
    } catch (e) { /* ignore */ }
  }
  let resolveOpen; const opened_ = new Promise(r => { resolveOpen = r; });
  function onReady() {
    dclAt = performance.now();
    if (!connected()) { resolveOpen(); return; }
    exclusive(() => doSync({ open: true })).then(() => resolveOpen());
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", onReady); else setTimeout(onReady, 0);
  for (const ev of ["pointerdown", "keydown", "input"]) addEventListener(ev, () => { interacted = true; }, true);
  setInterval(() => {
    if (document.visibilityState !== "visible" || !connected()) return;
    const s = readSt();
    if (scanAll(s)) { writeSt(s); startTimer(); }
  }, 5000);
  addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
    else if (connected() && Date.now() - (Number(readSt().last) || 0) > 60000) syncSoon();
  });
  addEventListener("storage", e => {
    if (e.key === STATE_KEY) { notify(); return; }
    if (e.key && PAGE_SET.has(e.key) && KEYS[e.key] && connected()) { pending[e.key] = { raw: e.newValue, enc: null, a: null, src: "storage" }; notify(); }
  });

  // Guidet læring holds the Mine ord groups in memory and writes them all back: a stale page would delete a group that
  // arrived through another tab, and the deletion would sync. So it reloads when the stored groups change under it.
  if (PAGE === "assisted-learning.html") {
    const MINE = "pd3-assisted-learning:mine:v1";
    let left = null;
    addEventListener("storage", e => { if (e.key === MINE && connected()) location.reload(); });
    addEventListener("pagehide", () => { left = getRaw(MINE); });
    addEventListener("pageshow", e => { if (e.persisted && connected() && getRaw(MINE) !== left) location.reload(); });
  }

  // ── #sync=<code> link: removed from the address at once ────────────────────────────────
  let link = null;
  if (location.hash.startsWith("#sync=")) {
    const c = clean(location.hash.slice(6));
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* ignore */ }
    if (CODE_RE.test(c) && clean(readSt().code) !== c) link = c;
  }

  function enabled() { return true; }
  const deep = o => JSON.parse(JSON.stringify(o));
  window.PD3Sync = {
    enabled, connected, code: () => format(clean(readSt().code)), lastSync: () => Number(readSt().last) || 0,
    create, join, disconnect, syncNow, reset, pendingLink: () => link, onState: fn => { listeners.push(fn); },
    failed: () => failed, pending: () => Object.keys(pending).length > 0, applyPending, dismissPending,
    _keys: Object.freeze(deep(KEYS)), _open: opened_,
  };
})();

/* Move the progress from the top bar (PD3-11, PD3-91): a button right before the light/dark button opens a popup that asks one
   thing, which way: "Hent hertil" (camera or a typed code) or "Send herfra" (this device's code and QR code). Also the note
   "Nyt fremskridt fra din anden enhed." Sync logic is in sync.js; this file only builds the interface. Mounts only when PD3Sync.enabled(). */
(() => {
  "use strict";
  if (!window.PD3Sync || !PD3Sync.enabled()) return;
  const themeBtn = document.querySelector(".themebtn");
  if (!themeBtn) return;
  const el = PD3.el;
  const QR_SRC = "assets/qrcode.4da2e4c3a6.js";
  const SVG_NS = "http://www.w3.org/2000/svg";
  const bi = (da, en, tag = "span") => el(tag, { class: "bi" }, el("span", { class: "da", lang: "da" }, da), el("span", { class: "en", lang: "en" }, en));
  Object.assign(I18N, {
    "sync.btn": ["Flyt fremskridt", "Move progress"],
    "sync.btn.on": ["Flyt fremskridt (synkroniseret)", "Move progress (synced)"],
    "sync.btn.new": ["Flyt fremskridt (nyt fremskridt venter)", "Move progress (new progress waiting)"],
  });

  // With a code connected, "only in this browser" is no longer true for the synced pages.
  // The sentence is swapped inside I18N, so a later language switch or repaint keeps the right wording.
  const synced = (da, en) => ({ da: [da, "Fremskridt gemmes i denne browser og synkroniseres med din kode."], en: [en, "Progress is stored in this browser and synced with your code."] });
  const WHERE = {
    "footer": synced("Fremskridt gemmes kun i denne browser.", "Progress is stored only in this browser."),
    "or.footer": synced("Fremskridt gemmes kun i denne browser.", "Progress is stored only in this browser."),
    "pr.footer": { da: ["Din tekst gemmes kun i denne browser.", "Din tekst gemmes i denne browser og synkroniseres med din kode."],
                   en: ["Your text is stored only in this browser.", "Your text is stored in this browser and synced with your code."] },
    "foot": synced("Fremskridt gemmes kun i denne browser.", "Progress is stored only in this browser."),        // Guidet læring
    "of.footer": { da: ["Dit fremskridt og lydindstillingen gemmes kun i denne browser – brug Eksportér for at flytte dem.", "Dit fremskridt gemmes i denne browser og synkroniseres med din kode. Lydindstillingen gemmes kun her."],
                   en: ["Your progress and the sound setting are stored only in this browser – use Export to move them.", "Your progress is stored in this browser and synced with your code. The sound setting is stored only here."] },
    "info.p3": { da: ["Fremskridt gemmes kun i denne browser på denne enhed.", "Fremskridt gemmes i denne browser og synkroniseres med din kode."],
                 en: ["Progress is stored only in this browser on this device.", "Progress is stored in this browser and synced with your code."] },
    "idx.cd.hint": { da: ["Gemmes kun i denne browser.", "Gemmes i denne browser og synkroniseres med din kode."],
                     en: ["Saved only in this browser.", "Saved in this browser and synced with your code."] },
  };
  const plain = {};   // key → the page's own [da, en]
  function footers() {
    const on = PD3Sync.connected();
    for (const [key, w] of Object.entries(WHERE)) {
      if (!I18N[key]) continue;                 // another page's string
      const own = plain[key] || (plain[key] = I18N[key]);
      const next = on ? [own[0].replace(...w.da), own[1].replace(...w.en)] : own;
      const was = t(key);
      I18N[key] = next;
      const now = t(key);
      if (was === now) continue;
      document.querySelectorAll(`[data-i18n="${key}"]`).forEach(n => { n.textContent = now; });
      // texts a page wrote itself (the footer, the help dialog)
      document.querySelectorAll("#foot, dialog p").forEach(n => { if (n.textContent === was) n.textContent = now; });
    }
  }

  let btn, pop, tab = "menu", scanner = null, qrLoading = null, noteEl = null, copyTimer = null;
  const tabs = {}, panels = {};
  let menuEl, backBtn;
  let delPanel, scanSlot, scanInput, scanConnect, scanRetry, scanMsg, switchLine, delStatus, linkMsg = false;

  const format = c => c.replace(/(.{4})(?=.)/g, "$1-");
  const clock = ms => { const d = new Date(ms); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
  const folder = p => p.replace(/[^/]*$/, "");
  const syncLink = c => location.origin + folder(location.pathname) + "index.html#sync=" + c.replace(/-/g, "");

  // ── camera: BarcodeDetector only (no library); other browsers use the phone's camera app ──
  const camOk = () => !!(window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.BarcodeDetector);
  /** a decoded text counts when it is a bare code, or a link into this site's folder with #sync=<code> */
  function codeFrom(text) {
    const s = String(text || "").trim(), RE = /^[A-Z2-9]{16}$/;
    const bare = s.toUpperCase().replace(/-/g, "");
    if (/^[A-Za-z0-9-]+$/.test(s) && RE.test(bare)) return bare;
    try {
      const u = new URL(s), m = /^#sync=([A-Za-z0-9-]+)$/.exec(u.hash);
      if (m && folder(u.pathname) === folder(location.pathname) && RE.test(m[1].toUpperCase().replace(/-/g, ""))) return m[1].toUpperCase().replace(/-/g, "");
    } catch (e) { /* not a link */ }
    return null;
  }
  function errKind(e) {
    const n = e && e.name;
    if (n === "NotAllowedError" || n === "SecurityError" || n === "PermissionDeniedError") return "denied";
    if (n === "NotFoundError" || n === "OverconstrainedError" || n === "DevicesNotFoundError") return "nocamera";
    if (n === "NotReadableError" || n === "TrackStartError" || n === "AbortError") return "busy";
    return "other";
  }
  function startCamera(slot, onCode, onError) {
    const video = el("video", { class: "syncvideo", playsinline: "", muted: "", autoplay: "" });
    video.muted = true;
    slot.replaceChildren(video);
    let stopped = false, stream = null, iv = null;
    const stop = () => {
      stopped = true; clearInterval(iv);
      if (stream) stream.getTracks().forEach(t => t.stop());
      stream = null; video.srcObject = null; slot.replaceChildren();
    };
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }).then(s => {
      if (stopped) { s.getTracks().forEach(t => t.stop()); return; }
      stream = s; video.srcObject = s;
      const p = video.play(); if (p && p.catch) p.catch(() => {});
      let det; try { det = new BarcodeDetector({ formats: ["qr_code"] }); } catch (e) { stop(); onError("other"); return; }
      let busy = false;
      iv = setInterval(async () => {
        if (busy || stopped) return;
        busy = true;
        try {
          for (const b of await det.detect(video)) { const c = codeFrom(b.rawValue); if (c && !stopped) { stop(); onCode(c); break; } }
        } catch (e) { /* a frame that cannot be read: try the next */ }
        busy = false;
      }, 150);
    }, e => { if (!stopped) { stop(); onError(errKind(e)); } });
    return { stop };
  }
  function stopScan() { if (scanner) { const s = scanner; scanner = null; s.stop(); } }

  // ── QR code ──────────────────────────────────────────────────────────────────────────
  function loadQr() {
    if (window.qrcode) return Promise.resolve();
    if (!qrLoading) qrLoading = new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = QR_SRC;
      s.onload = () => (window.qrcode ? ok() : no(new Error("qrcode")));
      s.onerror = () => { qrLoading = null; no(new Error("qrcode")); };
      document.head.appendChild(s);
    });
    return qrLoading;
  }
  function qrSvg(text) {
    const qr = qrcode(0, "M"); qr.addData(text); qr.make();
    const n = qr.getModuleCount(), quiet = 4, size = n + quiet * 2;
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
    const svg = document.createElementNS(SVG_NS, "svg");
    for (const [k, v] of [["viewBox", `0 0 ${size} ${size}`], ["width", "200"], ["height", "200"], ["role", "img"], ["aria-label", "QR-kode til synkronisering"]]) svg.setAttribute(k, v);
    const bg = document.createElementNS(SVG_NS, "rect");
    bg.setAttribute("width", String(size)); bg.setAttribute("height", String(size)); bg.setAttribute("fill", "#ffffff");
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d); path.setAttribute("fill", "#000000"); path.setAttribute("shape-rendering", "crispEdges");
    svg.append(bg, path);
    return svg;
  }

  // ── button ────────────────────────────────────────────────────────────────────────────
  // "synced" = the last attempt succeeded and this code has been synced at least once (a code alone is not enough)
  const syncedOk = () => PD3Sync.connected() && PD3Sync.lastSync() > 0 && !PD3Sync.failed();
  function updateButton() {
    const on = syncedOk(), news = PD3Sync.pending(), label = t(news ? "sync.btn.new" : on ? "sync.btn.on" : "sync.btn");
    btn.title = label; btn.setAttribute("aria-label", label);
    const txt = btn.querySelector(".syncbtn-t"); if (txt) txt.textContent = t("sync.btn");
    btn.classList.toggle("on", on);
    btn.classList.toggle("news", news);
  }
  function statusNode() {
    const last = PD3Sync.lastSync();
    if (PD3Sync.failed()) return bi("Ingen forbindelse. Prøv igen.", "No connection. Try again.");
    return last ? bi("Synkroniseret · sidst " + clock(last), "Synced · last " + clock(last)) : bi("Ikke synkroniseret endnu", "Not synced yet");
  }
  let retryBtn = null, shownSynced = false;
  function refreshStatus() {
    if (delStatus && delStatus.isConnected) delStatus.replaceChildren(statusNode());
    if (retryBtn && retryBtn.isConnected) retryBtn.hidden = !(PD3Sync.failed() || !PD3Sync.lastSync());
  }

  // ── Del ──────────────────────────────────────────────────────────────────────────────
  function createView() {
    const make = el("button", { type: "button", class: "btn solid" }, bi("Opret kode", "Create code"));
    make.addEventListener("click", () => { make.disabled = true; PD3Sync.create().then(() => { updateButton(); renderDel(); }); });
    return el("div", { class: "syncview" },
      bi("Del dit fremskridt med din anden enhed. Den anden enhed scanner QR-koden.", "Share your progress with your other device. The other device scans the QR code.", "p"),
      make,
      el("p", { class: "syncsmall" }, bi("Fremskridtet gemmes også på en server under koden. Kun den, der har koden, kan hente det.", "Your progress is also stored on a server under the code. Only someone with the code can fetch it.")));
  }
  function connectedView() {
    const code = PD3Sync.code();
    shownSynced = PD3Sync.lastSync() > 0;
    delStatus = el("p", { class: "syncmsg", role: "status" }, statusNode());
    retryBtn = el("button", { type: "button", class: "btn", hidden: !(PD3Sync.failed() || !shownSynced) }, bi("Prøv igen", "Try again"));
    retryBtn.addEventListener("click", () => { retryBtn.disabled = true; PD3Sync.syncNow().then(() => { retryBtn.disabled = false; updateButton(); refreshStatus(); }); });
    if (!shownSynced) {   // the code is shown only after the first sync for it succeeded
      return el("div", { class: "syncview" }, bi("Koden er oprettet, men er ikke synkroniseret endnu.", "The code is created, but not synced yet.", "p"), delStatus, el("div", { class: "syncrow" }, retryBtn),
        el("div", { class: "syncfoot" }, disconnectButton()));
    }
    const card = el("div", { class: "syncqr" });
    loadQr().then(() => card.append(qrSvg(syncLink(code))), () => {});
    const copy = el("button", { type: "button", class: "btn" }, bi("Kopiér kode", "Copy code"));
    copy.addEventListener("click", () => {
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText(PD3Sync.code()).then(() => {
        delStatus.replaceChildren(bi("Koden er kopieret.", "Code copied."));
        clearTimeout(copyTimer); copyTimer = setTimeout(refreshStatus, 2500);
      }, () => {});
    });
    return el("div", { class: "syncview" },
      bi("Scan QR-koden med kameraet på din anden enhed.", "Scan the QR code with the camera on your other device.", "p"),
      card, el("code", { class: "synccode" }, code), delStatus, el("div", { class: "syncrow" }, copy, retryBtn), el("div", { class: "syncfoot" }, disconnectButton()));
  }
  function disconnectButton() {
    const dis = el("button", { type: "button", class: "btn quiet" }, bi("Afbryd", "Disconnect"));
    dis.addEventListener("click", () => {
      const yes = el("button", { type: "button", class: "btn solid" }, bi("Afbryd", "Disconnect"));
      const no = el("button", { type: "button", class: "btn quiet" }, bi("Annullér", "Cancel"));
      const box = el("div", { class: "syncconfirm", role: "group" },
        bi("Afbryd synkronisering på denne enhed? Dit fremskridt bliver her.", "Disconnect sync on this device? Your progress stays here.", "p"),
        el("div", { class: "syncrow" }, yes, no));
      const back = () => { box.replaceWith(dis); dis.focus(); };
      no.addEventListener("click", back);
      yes.addEventListener("click", () => { PD3Sync.disconnect(); updateButton(); renderDel(); });
      box.addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); back(); } });
      dis.replaceWith(box); no.focus();
    });
    return dis;
  }
  function renderDel() { delPanel.replaceChildren(PD3Sync.connected() ? connectedView() : createView()); }

  // ── Scan ─────────────────────────────────────────────────────────────────────────────
  const joinMsg = r => r === "notfound" ? bi("Koden findes ikke.", "That code doesn't exist.") : bi("Ingen forbindelse. Prøv igen.", "No connection. Try again.");
  function camMsg(kind) {
    if (kind === "denied") return bi("Kameraet er blokeret. Giv adgang i browserens indstillinger, eller skriv koden.", "The camera is blocked. Allow it in the browser settings, or type the code.");
    if (kind === "nocamera") return bi("Der er intet kamera. Skriv koden.", "No camera found. Type the code.");
    if (kind === "busy") return bi("Kameraet bruges af en anden app.", "Another app is using the camera.");
    return bi("Kameraet kunne ikke startes. Skriv koden.", "The camera couldn't start. Type the code.");
  }
  const setMsg = node => { scanMsg.replaceChildren(...(node ? [node] : [])); };
  function buildScan() {
    scanSlot = el("div", { class: "scanslot" });
    switchLine = el("p", { class: "syncsmall", hidden: true }, bi("Denne enhed skifter fra sin nuværende kode.", "This device switches from its current code."));
    scanInput = el("input", { type: "text", class: "syncinput", placeholder: "XXXX-XXXX-XXXX-XXXX", autocapitalize: "characters", autocomplete: "off", spellcheck: "false", "aria-label": "Synkode · Sync code" });
    scanConnect = el("button", { type: "button", class: "btn solid" }, bi("Forbind", "Connect"));
    scanRetry = el("button", { type: "button", class: "btn", hidden: true }, bi("Prøv igen", "Try again"));
    scanMsg = el("p", { class: "syncmsg", role: "status" });
    scanInput.addEventListener("keydown", e => { if (e.key === "Enter") scanConnect.click(); });
    scanConnect.addEventListener("click", () => {
      if (!/[a-z0-9]/i.test(scanInput.value)) { setMsg(bi("Skriv koden først.", "Type the code first.")); scanInput.focus(); return; }
      stopScan(); scanConnect.disabled = true; setMsg(null);
      PD3Sync.join(scanInput.value).then(r => {
        if (r === "ok") { setMsg(bi("Forbundet. Siden genindlæses …", "Connected. Reloading the page …")); location.reload(); return; }
        scanConnect.disabled = false; scanRetry.hidden = !camOk(); setMsg(joinMsg(r));
      });
    });
    scanRetry.addEventListener("click", startScan);
    return el("div", { class: "syncview" }, scanSlot,
      el("p", { class: "syncsmall" }, camOk()
        ? bi("Ret kameraet mod QR-koden på din anden enhed, eller skriv koden.", "Point the camera at the QR code on your other device, or type the code.")
        : bi("Åbn kameraet på din telefon, og ret det mod QR-koden. Eller skriv koden her.", "Open the camera on your phone and point it at the QR code. Or type the code here.")),
      switchLine, scanInput, el("div", { class: "syncrow" }, scanConnect, scanRetry), scanMsg);
  }
  function startScan() {
    stopScan(); setMsg(null); scanRetry.hidden = true;
    if (!camOk()) return;
    scanner = startCamera(scanSlot, code => {
      scanner = null; scanInput.value = format(code);
      setMsg(bi("Kode fundet. Tryk Forbind.", "Code found. Press Connect.")); scanConnect.focus();
    }, kind => { scanner = null; setMsg(camMsg(kind)); scanRetry.hidden = false; });
  }

  // ── popup ────────────────────────────────────────────────────────────────────────────
  // one view at a time: the question (menu), "del" = Send herfra, "scan" = Hent hertil
  function select(name, quiet) {
    tab = name;
    menuEl.hidden = name !== "menu"; backBtn.hidden = name === "menu";
    for (const n of ["del", "scan"]) panels[n].hidden = n !== name;
    if (name !== "scan") stopScan();
    if (name === "del") renderDel();
    if (name === "scan") { switchLine.hidden = !PD3Sync.connected(); if (!quiet && !scanner) startScan(); }
  }
  function place() {
    const wide = matchMedia("(min-width: 641px)").matches, r = btn.getBoundingClientRect();
    const bar = document.querySelector(".topbar"), top = Math.max(8, (wide || !bar ? r.bottom : bar.getBoundingClientRect().bottom) + 8);
    pop.style.top = top + "px";
    pop.style.maxHeight = Math.max(160, innerHeight - top - 16) + "px";
    pop.style.right = wide ? Math.max(8, Math.round(innerWidth - r.right)) + "px" : "";
  }
  function open(name, preset) {
    if (preset) { scanInput.value = format(preset); setMsg(bi("Tryk Forbind for at hente fremskridtet.", "Press Connect to fetch the progress.")); }
    pop.hidden = false; place();
    btn.setAttribute("aria-expanded", "true");
    document.addEventListener("keydown", onKey); document.addEventListener("pointerdown", onDown); addEventListener("resize", place);
    select(name, !!preset);
    (name === "menu" ? tabs.scan : backBtn).focus();
  }
  function close(refocus) {
    if (pop.hidden) return;
    stopScan(); pop.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); removeEventListener("resize", place);
    if (refocus) btn.focus();
  }
  const onKey = e => { if (e.key === "Escape" && !e.defaultPrevented) close(true); };
  const onDown = e => { if (!pop.contains(e.target) && !btn.contains(e.target)) close(false); };
  function build() {
    const x = el("button", { type: "button", class: "btn quiet" }, bi("Luk", "Close"));
    x.addEventListener("click", () => close(true));
    const choice = (n, cls, da, en) => {
      const c = tabs[n] = el("button", { type: "button", id: "syncTab-" + n, class: "btn " + cls }, bi(da, en));
      c.addEventListener("click", () => { select(n, false); backBtn.focus(); });
      return c;
    };
    menuEl = el("div", { class: "syncview", id: "syncMenu" },
      bi("Brug de samme ord på telefon og computer.", "Use the same words on phone and computer.", "p"),
      choice("scan", "solid", "Hent hertil", "Bring my progress to this device"), choice("del", "", "Send herfra", "Send from this device to another"));
    backBtn = el("button", { type: "button", class: "btn quiet syncback" }, bi("Tilbage", "Back"));
    backBtn.addEventListener("click", () => { select("menu"); tabs.scan.focus(); });
    const steps = el("ol", { class: "syncsteps" },
      el("li", null, bi("Åbn siden på den gamle enhed.", "Open the page on the old device.")),
      el("li", null, bi("Tryk Flyt fremskridt, så Send herfra.", "Tap Flyt fremskridt, then Send herfra.")),
      el("li", null, camOk() ? bi("Scan QR-koden her, eller skriv koden.", "Scan the QR code here, or type the code.")
        : bi("Scan QR-koden med telefonens kamera, eller skriv koden.", "Scan the QR code with your phone's camera, or type the code.")));
    delPanel = panels.del = el("div", { id: "syncPanel-del" });
    panels.scan = el("div", { id: "syncPanel-scan", hidden: true }, steps, buildScan());
    pop = el("div", { class: "syncpop sheet", role: "dialog", "aria-labelledby": "syncTitle", hidden: true },
      el("div", { class: "synchead" }, el("h2", { id: "syncTitle" }, bi("Flyt fremskridt", "Move progress")), x), backBtn, menuEl, delPanel, panels.scan);
    document.body.append(pop);
  }

  // ── note: new progress from the other device ────────────────────────────────────────
  function showNote() {
    const want = PD3Sync.pending();
    if (!want) { if (noteEl) { noteEl.remove(); noteEl = null; } return; }
    if (noteEl) return;
    const go = el("button", { type: "button", class: "btn solid" }, bi("Opdatér siden", "Reload page"));
    const later = el("button", { type: "button", class: "btn quiet" }, bi("Senere", "Later"));
    go.addEventListener("click", () => { go.disabled = true; PD3Sync.applyPending(); });
    later.addEventListener("click", () => { PD3Sync.dismissPending(); btn.focus({ preventScroll: true }); });
    noteEl = el("div", { class: "syncnote sheet", role: "status" }, bi("Nyt fremskridt fra din anden enhed.", "New progress from your other device.", "p"), el("div", { class: "syncrow" }, go, later));
    // in normal flow, directly under the top bar: it pushes the page down while it shows and covers nothing
    const bar = document.querySelector(".topbar");
    if (bar) bar.after(noteEl); else document.body.prepend(noteEl);
  }

  // ── mount ────────────────────────────────────────────────────────────────────────────
  build();
  btn = el("button", { type: "button", class: "iconbtn syncbtn", "aria-haspopup": "dialog", "aria-expanded": "false" });
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 9A8.5 8.5 0 0 0 5.2 6.2L3 8.5"/><path d="M3 3.5v5h5"/><path d="M3.5 15a8.5 8.5 0 0 0 15.3 2.8L21 15.5"/><path d="M21 20.5v-5h-5"/></svg>';
  btn.append(el("span", { class: "syncbtn-t" }));
  themeBtn.before(btn);
  updateButton();
  // connected: straight to this device's code and status; else the question
  const first = () => (PD3Sync.connected() ? "del" : "menu");
  btn.addEventListener("click", () => { if (pop.hidden) open(first(), null); else close(true); });
  addEventListener("pagehide", stopScan);
  PD3Sync.onState(() => {
    updateButton(); refreshStatus(); showNote(); footers();
    if (!pop.hidden && tab === "del" && PD3Sync.connected() && shownSynced !== (PD3Sync.lastSync() > 0)) renderDel();
  });
  // the pages add their own strings and draw their footers after this file runs
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", footers); else setTimeout(footers, 0);
  const link = PD3Sync.pendingLink();
  if (link) open("scan", link);
  // the page's introduction opens "Hent hertil" itself, and is not shown over a sync link
  window.PD3SyncUI = { link: !!link, open: view => open(view === "get" ? "scan" : view, null) };
})();

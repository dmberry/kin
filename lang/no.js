/*
 * Norsk (bokmål). The explorer's wording in Norwegian: see js/lang.js.
 * `words` is a whole piece of text as the page has it in English. `rules` are for text with a name or a number
 * in it: a pattern for the whole text, and the wording, where $1 is what the first bracket caught and {$1} is
 * that text translated in turn.
 */
(function () {
  'use strict';
  // ---------- relationships ----------
  // The page words a relationship in English from a fixed set of patterns ("3rd great-grandfather", "second cousin
  // of one of your great-grandparents", "wife of your uncle"). Each pattern is read here and worded in Norwegian.
  // A noun's gender is kept with it, for "din", "ditt" or "dine" and for "en" or "et": c common, n neuter, p plural.
  function count(great) {      // "", "great-", "great-great-", "3rd great-": how many
    if (!great) return 0;
    var m = /^(\d+)(?:st|nd|rd|th) great-$/.exec(great);
    return m ? +m[1] : great === 'great-great-' ? 2 : great === 'great-' ? 1 : -1;
  }
  function deep(n, zero, one, rest) {      // beste-, olde-, tippolde-, 2× tippolde- ...
    return n === 0 ? zero : n === 1 ? one : (n > 2 ? (n - 1) + '× ' : '') + 'tipp' + rest;
  }
  var PLAIN = { father: ['far', 'c'], mother: ['mor', 'c'], parent: ['forelder', 'c'], son: ['sønn', 'c'], daughter: ['datter', 'c'], child: ['barn', 'n'],
    brother: ['bror', 'c'], sister: ['søster', 'c'], sibling: ['søsken', 'n'], 'half-brother': ['halvbror', 'c'], 'half-sister': ['halvsøster', 'c'],
    'half-sibling': ['halvsøsken', 'n'], husband: ['ektemann', 'c'], wife: ['kone', 'c'], spouse: ['ektefelle', 'c'], 'the same person': ['samme person', 'c'] };
  var COUSIN = { first: 'søskenbarn', second: 'tremenning', third: 'firmenning', fourth: 'femmenning', fifth: 'seksmenning', sixth: 'sjumenning',
    seventh: 'åttemenning', eighth: 'nimenning', ninth: 'timenning', tenth: 'ellevemenning' };
  function term(s) {
    if (PLAIN[s]) return PLAIN[s];
    var m = /^(\w+|\d+(?:st|nd|rd|th)) cousin$/.exec(s);
    if (m) return COUSIN[m[1]] ? [COUSIN[m[1]], m[1] === 'first' ? 'n' : 'c'] : /^\d/.test(m[1]) ? [(parseInt(m[1], 10) + 1) + '-menning', 'c'] : null;
    m = /^((?:\d+(?:st|nd|rd|th) great-|great-great-|great-)?)(grandfather|grandmother|grandparents|grandparent|grandson|granddaughter|grandchild|uncle or aunt|uncle|aunt|nephew or niece|nephew|niece)$/.exec(s);
    if (!m) return null;
    var n = count(m[1]), w = m[2];
    if (n < 0) return null;
    if (w === 'grandfather') return [deep(n, 'bestefar', 'oldefar', 'oldefar'), 'c'];
    if (w === 'grandmother') return [deep(n, 'bestemor', 'oldemor', 'oldemor'), 'c'];
    if (w === 'grandparent') return [deep(n, 'besteforelder', 'oldeforelder', 'oldeforelder'), 'c'];
    if (w === 'grandparents') return [deep(n, 'besteforeldre', 'oldeforeldre', 'oldeforeldre'), 'p'];
    if (/^grand(son|daughter|child)$/.test(w)) return [deep(n, 'barnebarn', 'oldebarn', 'oldebarn'), 'n'];
    var up = { uncle: 'onkel', aunt: 'tante', 'uncle or aunt': 'onkel eller tante', nephew: 'nevø', niece: 'niese', 'nephew or niece': 'nevø eller niese' }[w];
    if (n === 0) return [up, 'c'];
    return [deep(n, '', 'grand' + up, 'olde' + up).replace('tippolde', n === 2 ? 'olde' : 'tippolde').replace(/^(\d+)× /, function (all, k) { return k > 2 ? (k - 1) + '× ' : ''; }), 'c'];
  }
  function owner(name) { return /[sxzSXZ]$/.test(name) ? name + '’' : name + 's'; }
  // whose: "your", "Eve Stone’s", "your wife’s", "Eve Stone’s husband’s", before a noun of the gender given
  var WHO = "(your(?: (?:husband|wife|spouse)’s)?|.+?’s(?: (?:husband|wife|spouse)’s)?)";
  function whose(who, g) {
    var m = /^(.*?) ?(husband|wife|spouse)’s$/.exec(who), by = m ? ' ' + { husband: 'ektemanns', wife: 'kones', spouse: 'ektefelles' }[m[2]] : '';
    var first = m ? m[1] : who;
    if (first === 'your') return m ? 'din' + by : g === 'n' ? 'ditt' : g === 'p' ? 'dine' : 'din';
    return owner(first.replace(/’s$/, '')) + by;
  }
  function a(g) { return g === 'n' ? 'et' : 'en'; }
  function phrase(s) {      // -> [wording, gender of its first noun], or null
    var one = term(s), m, x, y;
    if (one) return one;
    if ((m = new RegExp('^(.+ cousin) of one of ' + WHO + ' ((?:\\d+(?:st|nd|rd|th) great-|great-great-|great-)?grandparents)$').exec(s)) && (x = term(m[1])) && (y = term(m[3])))
      return [x[0] + ' til en av ' + whose(m[2], 'p') + ' ' + y[0], x[1]];
    if ((m = new RegExp('^(.+ cousin) of ' + WHO + ' (father|mother|parent)$').exec(s)) && (x = term(m[1])) && (y = term(m[3])))
      return [x[0] + ' til ' + whose(m[2], y[1]) + ' ' + y[0], x[1]];
    if ((m = new RegExp('^(.+?) of ' + WHO + ' (.+ cousin)$').exec(s)) && (x = term(m[1])) && (y = term(m[3])))
      return [x[0] + ' av ' + whose(m[2], y[1]) + ' ' + y[0], x[1]];
    if ((m = /^(husband|wife|spouse) of a (.+)$/.exec(s)) && (y = phrase(m[2]))) return [PLAIN[m[1]][0] + ' til ' + a(y[1]) + ' ' + y[0], 'c'];
    if ((m = /^(husband|wife|spouse) of (.+)$/.exec(s)) && (y = phrase(m[2]))) return [PLAIN[m[1]][0] + ' til ' + y[0], 'c'];
    if ((m = new RegExp('^' + WHO + ' (.+)$').exec(s)) && (x = term(m[2]))) return [whose(m[1], x[1]) + ' ' + x[0], x[1]];
    return null;
  }
  function kin(m) { var r = phrase(m[0]); return r ? r[0] : null; }

  var SIDE = { 'both sides': 'begge sider', "father's side": 'fars side', "mother's side": 'mors side' };
  function side(s) { return SIDE[s] || s; }

  (window.KIN_PACKS = window.KIN_PACKS || {}).no = {
  name: 'Norsk',
  html: 'nb',
  words: {
    // the menu
    'Tree': 'Tre', 'Fan': 'Vifte', 'Relationship': 'Slektskap', 'Person': 'Person', 'People': 'Personer', 'Everyone': 'Alle',
    'Surnames': 'Etternavn', 'Households': 'Husstander', 'Places': 'Steder', 'Map': 'Kart', 'Places of birth': 'Fødesteder',
    'Burials': 'Gravsteder', 'Pictures': 'Bilder', 'Photographs': 'Fotografier', 'Research': 'Forskning', 'To look up': 'Å slå opp', 'Checks': 'Kontroller',
    'Sources': 'Kilder', 'Overview': 'Oversikt',
    // the top bar and the passphrase screen
    'Find a person': 'Finn en person', 'Who are you?': 'Hvem er du?', 'You:': 'Du:', 'Not me': 'Ikke meg', 'This is me': 'Dette er meg',
    'Light or dark': 'Lyst eller mørkt', 'Language': 'Språk', 'Family tree': 'Slektstre', 'Passphrase': 'Passfrase', 'Open': 'Åpne',
    'Opening…': 'Åpner…', 'That passphrase did not open it.': 'Den passfrasen åpnet det ikke.', 'Nothing is here yet.': 'Her er det ingenting ennå.',
    'This page is private. Type the passphrase you were given.': 'Denne siden er privat. Skriv passfrasen du har fått.',
    // sides of the family
    'Side of the family': 'Side av familien', 'All': 'Alle', 'Both sides of the family': 'Begge sider av familien', 'Father': 'Far', 'Mother': 'Mor',
    "Father's side": 'Fars side', "Mother's side": 'Mors side', "father's side": 'fars side', "mother's side": 'mors side',
    // evidence
    'Documented': 'Dokumentert', 'Probable': 'Sannsynlig', 'Possible': 'Mulig', 'Family information': 'Familieopplysning', 'Evidence': 'Belegg',
    'record on Ancestry': 'post på Ancestry', 'image': 'bilde',
    // a life
    'Born': 'Født', 'Died': 'Død', 'Lived': 'Bodde', 'Buried': 'Gravlagt', 'Baptised': 'Døpt', 'Married': 'Gift', 'Children': 'Barn', 'Work': 'Arbeid',
    'Spouse': 'Ektefelle', 'Child': 'Barn', 'Property': 'Eiendom', 'Office': 'Verv', 'Probate': 'Skifte', 'Lease': 'Bygsel', 'Retirement': 'Kår',
    'Inheritance': 'Arv', 'Migration': 'Flytting', 'Emigration': 'Utvandring', 'Immigration': 'Innvandring', 'Note': 'Merknad', 'Name variant': 'Navnevariant',
    'Description': 'Beskrivelse', 'Service': 'Tjeneste', 'Military': 'Militærtjeneste', 'Burial': 'Begravelse', 'Baptism': 'Dåp', 'Christening': 'Dåp',
    'Confirmation': 'Konfirmasjon', 'Will': 'Testamente', 'Engagement': 'Forlovelse', 'Divorce': 'Skilsmisse', 'Fact': 'Opplysning',
    'Religion': 'Religion', 'Occupation': 'Yrke', 'Residence': 'Bosted', 'Census': 'Folketelling', 'Education': 'Utdanning', 'Class': 'Klasse',
    'Birth': 'Fødsel', 'Marriage': 'Ekteskap', 'Death': 'Dødsfall', 'Other': 'Annet', 'Parents': 'Foreldre', 'Grandparents': 'Besteforeldre',
    'Great-grandparents': 'Oldeforeldre', 'Siblings': 'Søsken', 'Brothers and sisters': 'Søsken', 'Or father': 'Eller far', 'Or mother': 'Eller mor',
    'Story': 'Livshistorie', 'Open questions': 'Åpne spørsmål', 'Research notes': 'Forskningsnotater', 'Working life': 'Arbeidsliv',
    'Life in order': 'Livet i rekkefølge', 'Year': 'År', 'Event': 'Hendelse', 'What is recorded': 'Hva som er nedtegnet', 'Source': 'Kilde',
    'Also recorded': 'Også nedtegnet', 'Unknown': 'Ukjent', 'unknown': 'ukjent', 'Not stated': 'Ikke oppgitt', 'Cremated': 'Kremert',
    'Roman Catholic': 'Romersk-katolsk', 'Methodist': 'Metodist', 'Baptist': 'Baptist', 'Congregational': 'Kongregasjonalist',
    'Church of England': 'Den engelske kirke',
    'Professional': 'Akademiske og frie yrker', 'Lower middle class': 'Lavere middelklasse', 'Farm labouring class': 'Landarbeiderklasse',
    'Unskilled working class': 'Ufaglært arbeiderklasse', 'Semi-skilled working class': 'Delvis faglært arbeiderklasse',
    'Skilled working class': 'Faglært arbeiderklasse',
    "A broad grouping by occupation, after the Registrar General's social classes": 'En grov inndeling etter yrke, etter de britiske sosialklassene',
    // the tree and the fan
    'You are': 'Du er', 'Relationships are given from': 'Slektskap regnes fra', 'Showing': 'Viser', 'Ancestors found': 'Aner funnet',
    'Mother to mother': 'Mor til mor', 'Father to father': 'Far til far', 'Marked as notable': 'Merket som bemerkelsesverdig',
    'Surnames among direct ancestors': 'Etternavn blant direkte aner', 'Hide ancestors': 'Skjul aner', 'Show ancestors': 'Vis aner',
    'No one younger in the tree': 'Ingen yngre i treet', 'No parents in the tree': 'Ingen foreldre i treet', 'Fewer generations': 'Færre generasjoner',
    'More generations': 'Flere generasjoner', 'Hide brothers and sisters': 'Skjul søsken', 'Show brothers and sisters': 'Vis søsken',
    'Back to': 'Tilbake til', 'Fan chart of this person': 'Vifte for denne personen', 'Open this person': 'Åpne denne personen',
    'Tree of this person': 'Tre for denne personen', 'Full page': 'Hel side',
    "Seven generations. The father's line is on the left of each pair. Click a segment to move the fan to that person, double click to open their page.":
      'Sju generasjoner. Fars linje står til venstre i hvert par. Klikk på et felt for å flytte viften til den personen, og dobbeltklikk for å åpne siden deres.',
    // recordings, documents and photographs
    'Play the recording': 'Spill av opptaket', 'Play or pause': 'Spill av eller pause', 'Forward a minute': 'Ett minutt fram',
    'Position in the recording': 'Sted i opptaket', 'Speed': 'Hastighet', 'Transcript': 'Avskrift', 'Recordings': 'Opptak', 'Documents': 'Dokumenter',
    'Picture': 'Bilde', 'Photograph': 'Fotografi', 'Connected with': 'Knyttet til', 'In the picture': 'På bildet', 'This picture could not be opened': 'Bildet kunne ikke åpnes',
    'Others': 'Andre', 'None yet.': 'Ingen ennå.',
    // names
    'More on the name': 'Mer om navnet', 'What the dictionaries say': 'Hva oppslagsverkene sier', 'Where the name was found': 'Hvor navnet fantes',
    "Near the family's villages": 'Nær familiens bygder', 'In this tree': 'I dette treet', 'Every surname in the tree': 'Alle etternavn i treet',
    // lists
    'Direct ancestors only': 'Bare direkte aner', 'Name': 'Navn', 'Birthplace': 'Fødested', 'Place': 'Sted', 'Reference': 'Referanse',
    'Name, place, occupation': 'Navn, sted, yrke', 'Place, year or name': 'Sted, år eller navn', 'Type a name': 'Skriv et navn',
    'No relationship found in the tree': 'Ingen slektskap funnet i treet', 'Through': 'Gjennom', 'Nothing raised.': 'Ingenting å melde.',
    'None recorded.': 'Ingen nedtegnet.', 'Nothing listed.': 'Ingenting oppført.',
    // the map and burials
    'All generations': 'Alle generasjoner', 'Place shown': 'Sted som vises', 'Youngest generation shown': 'Yngste generasjon som vises',
    'Oldest generation shown': 'Eldste generasjon som vises', 'Show all': 'Vis alle', 'Close': 'Lukk', 'younger': 'yngre', 'older': 'eldre',
    'Zoom in': 'Zoom inn', 'Zoom out': 'Zoom ut', 'contributors': 'bidragsytere', 'Cemetery': 'Kirkegård', 'Crematorium': 'Krematorium',
    'Military Cemetery': 'Krigskirkegård', 'Burial ground not recorded': 'Gravsted ikke nedtegnet',
    'Direct ancestors with no burial recorded': 'Direkte aner uten nedtegnet gravsted',
    // sources and research
    "What the trees cite. A family tree as a source is another person's compilation.": 'Det slektstrærne viser til. Et slektstre som kilde er en annen persons sammenstilling.',
    'Id': 'Id', 'Title': 'Tittel', 'Kind': 'Type', 'Repository': 'Arkiv', 'Wanted': 'Ønsket', 'Research queue': 'Forskningskø',
    'What is being looked for, and where it stands, from the family\'s research queue.': 'Hva det letes etter, og hvor det står, fra familiens forskningskø.',
    'Lead': 'Spor', 'Status': 'Status', 'Priority': 'Prioritet', 'Goal': 'Mål', 'Record sets': 'Kildesamlinger', 'The queue is empty.': 'Køen er tom.',
    // checks
    'Died before birth': 'Død før fødsel', 'Birth years disagree': 'Fødselsår stemmer ikke overens', 'Possible duplicate': 'Mulig dublett',
    'Age over 105': 'Alder over 105', "Born after father's death": 'Født etter farens død', "Born after mother's death": 'Født etter morens død',
    'Spouses over 35 years apart': 'Ektefeller med over 35 års aldersforskjell', 'Marked living, born over 105 years ago': 'Merket som levende, født for over 105 år siden',
    'Dates and links in the tree that cannot all be right, or are unlikely. Each is a place to look, not a finding.':
      'Datoer og koblinger i treet som ikke alle kan stemme, eller som er usannsynlige. Hver av dem er et sted å se nærmere på, ikke et funn.',
    'with the same parents and the same date of birth. They may be one person.': 'med samme foreldre og samme fødselsdato. De kan være én person.',
    'checks raised': 'kontroller meldt',
    // smaller wording
    'At least one citation is to a record set': 'Minst én henvisning er til en kildesamling', 'Every citation is to a family tree': 'Hver henvisning er til et slektstre',
    'every citation is to a family tree': 'hver henvisning er til et slektstre', 'cites only family trees': 'viser bare til slektstrær', 'cites records': 'viser til kilder',
    'ancestors citing a record': 'aner med henvisning til en kilde', 'ancestors resting on trees only': 'aner som bare hviler på slektstrær', 'trees only': 'bare slektstrær',
    'In this tree the name is first met at': 'I dette treet møter vi navnet først i',
    'People the tree cites to the same census page. A household seen in the tree, before any return has been read here.':
      'Personer som treet knytter til samme folketellingsside. En husstand slik treet viser den, før noen telling er lest her.',
    'Say who you are, and relationships are given from you': 'Si hvem du er, så regnes slektskap fra deg',
    'The sound as it plays: its wave, and its spectrum from 50 Hz to 10 kHz. Click the right-hand panel to switch between bars and a spectrogram':
      'Lyden mens den spilles: bølgeformen og spekteret fra 50 Hz til 10 kHz. Klikk på panelet til høyre for å veksle mellom søyler og spektrogram',
    'What the second person is to the first, by blood or by one marriage, with the links between them.':
      'Hva den andre personen er for den første, ved slektskap eller gjennom ett ekteskap, med leddene mellom dem.',
    '[maiden name unknown]': '[pikenavn ukjent]', '[surname unknown]': '[etternavn ukjent]', '[surname unknown], family of': '[etternavn ukjent], familien til',
    ', next to': ', ved siden av', '. In the picture:': '. På bildet:', '. In the picture: not yet identified.': '. På bildet: ennå ikke identifisert.',
    'all': 'alle', 'and': 'og', 'both sides': 'begge sider', 'baptised': 'døpt', 'baptism': 'dåp', 'census': 'folketelling', 'cremated': 'kremert', 'death': 'dødsfall',
    'marriage': 'ekteskap', 'birth': 'fødsel', 'index': 'register', 'probate': 'skifte', 'service': 'tjeneste', 'photograph': 'fotografi', 'other': 'annet',
    'open': 'åpen', 'done': 'ferdig', 'dropped': 'lagt bort', 'needs_human': 'trenger en person', 'tree': 'tre', 'people': 'personer', 'direct ancestors': 'direkte aner', 'earliest birth year': 'tidligste fødselsår', 'female': 'kvinne',
    'male': 'mann', 'not known': 'ukjent', 'mother not known': 'mor ukjent', 'father not known': 'far ukjent', 'not in the tree': 'ikke i treet',
    'possible parent, not proved': 'mulig forelder, ikke bevist', 'related by marriage': 'i slekt gjennom ekteskap',
    'hover for details, click to hold them open': 'hold pekeren over for detaljer, klikk for å holde dem åpne',
    'line continues, click to follow': 'linjen fortsetter, klikk for å følge den', 'line stops here': 'linjen stopper her',
    // kinds of source
    'birth index': 'fødselsregister', 'death index': 'dødsregister', 'marriage index': 'ekteskapsregister', 'certificate': 'attest', 'civil-birth': 'fødselsattest',
    'civil-death': 'dødsattest', 'civil-marriage': 'vielsesattest', 'military': 'militært', 'newspaper': 'avis', 'oral history': 'muntlig overlevering',
    'parish register': 'kirkebok', 'published list': 'trykt liste', 'advertisement': 'annonse', 'research report': 'forskningsrapport', 'printed pamphlet': 'trykt hefte',
    'official notice': 'offisiell kunngjøring', 'council report': 'kommunal rapport', 'listed building entry': 'oppføring i fredningsregister',
    'census transcript': 'avskrift av folketelling', 'letter': 'brev', 'book': 'bok', 'website': 'nettsted', 'will': 'testamente', 'gravestone': 'gravstein',
    'directory': 'adressebok', 'map': 'kart', 'family': 'familie', 'family tree': 'slektstre', 'court record': 'rettsprotokoll', 'land record': 'eiendomsdokument',
    'tax list': 'skatteliste', 'emigration record': 'emigrantprotokoll', 'farm book': 'bygdebok', 'bygdebok': 'bygdebok',
    // more of the page's own wording
    'job: unknown': 'yrke: ukjent', 'living': 'lever', 'no citation': 'ingen henvisning', 'cites at least one record set': 'viser til minst én kildesamling',
    'hide a branch,': 'skjul en gren,', 'bring it back': 'hent den tilbake', '. Connected with:': '. Knyttet til:',
    'Father too old': 'Far for gammel', 'Father too young': 'Far for ung', 'Mother too old': 'Mor for gammel', 'Mother too young': 'Mor for ung',
    'What is wanted for each person, from their record. Direct ancestors first. A person with this mark in the tree has an entry here.':
      'Hva som ønskes for hver person, ut fra oppføringen deres. Direkte aner først. En person med dette merket i treet har en oppføring her.',
    'you': 'deg', 'Father, possibly': 'Far, muligens', 'Mother, possibly': 'Mor, muligens',
    'Newspapers': 'Aviser', 'Kind of picture': 'Slags bilde', 'Name, place or words': 'Navn, sted eller ord', 'No picture fits.': 'Ingen bilder passer.',
    // the help page
    'What the marks mean': 'Hva merkene betyr', 'How sure a fact is': 'Hvor sikker en opplysning er',
    'Every fact carries a dot. Rest the pointer on a dot, or tap it, to see its meaning.': 'Hver opplysning har en prikk. Hold pekeren over en prikk, eller trykk på den, for å se hva den betyr.',
    'read in a record': 'lest i en kilde', 'strong evidence, not read in a record': 'sterke holdepunkter, ikke lest i en kilde',
    'what the family or a family tree says': 'det familien eller et slektstre sier', 'some evidence, not proved': 'noen holdepunkter, ikke bevist',
    'A fact becomes documented only when the record has been seen. Where the evidence allows more than one answer, each is given, the likeliest first. Possible facts are left off the maps.':
      'En opplysning blir dokumentert først når kilden er sett. Der kildene gir rom for mer enn ett svar, vises hvert av dem, det mest sannsynlige først. Mulige opplysninger er ikke med på kartene.',
    'The boxes in the tree': 'Boksene i treet', 'a man': 'en mann', 'a woman': 'en kvinne',
    'what is known of this person comes only from family trees': 'det som er kjent om denne personen, kommer bare fra slektstrær',
    'the line goes further back: click to follow it': 'linjen går lenger tilbake: klikk for å følge den', 'the line stops here: no parents are known': 'linjen stopper her: ingen foreldre er kjent',
    'a possible parent, not proved': 'en mulig forelder, ikke bevist', 'hide a branch of the tree, and bring it back': 'skjul en gren av treet, og hent den tilbake',
    "the person's card: rest the pointer on it, or click to hold it open. Stronger where something is still to be looked up": 'personens kort: hold pekeren over det, eller klikk for å holde det åpent. Sterkere der noe ennå skal slås opp',
    'someone marked as notable': 'en som er merket som bemerkelsesverdig', "Beside a person's name": 'Ved siden av en persons navn',
    'at least one fact rests on a record': 'minst én opplysning hviler på en kilde', 'every fact rests on family trees': 'hver opplysning hviler på slektstrær',
    'nothing is cited yet': 'ingenting er henvist til ennå', 'Who you are': 'Hvem du er', 'Relationships are counted from one person. Press': 'Slektskap regnes fra én person. Trykk',
    'and choose yourself, and the site speaks of "your grandmother". Until then it names the person it counts from. The choice is kept in your browser.':
      'og velg deg selv, så snakker siden om «din bestemor». Til da navngir den personen den regner fra. Valget lagres i nettleseren din.',
    'Places and maps': 'Steder og kart',
    'The map shows where people were born, lived or died, keeping to the parts of the world the family lived in. Places further off are counted in words, and':
      'Kartet viser hvor folk ble født, bodde eller døde, og holder seg til de delene av verden familien levde i. Steder lenger unna telles i ord, og',
    'brings them in.': 'tar dem med.',
    'Size of the tree': 'Størrelse på treet', 'Smaller': 'Mindre', 'Larger': 'Større',
    'To you': 'Til deg', 'How you are related': 'Hvordan du er i slekt',
    'Kin bench': 'Kin bench', 'OpenStreetMap': 'OpenStreetMap', 'i': 'i', '+10s': '+10s', '+1m': '+1m', '−10s': '−10s'
  },
  rules: [
    ['Hide the ancestors of (.+)', 'Skjul anene til $1'],
    ['Show the ancestors of (.+)', 'Vis anene til $1'],
    ['Play the recording of (.+)\\. Click again to stop', 'Spill av opptaket av $1. Klikk igjen for å stoppe'],
    ['Play the recording of (.+)', 'Spill av opptaket av $1'],
    ['About (.+): (\\d+) to look up', 'Om $1: $2 å slå opp'],
    ['About (.+)', 'Om $1'],
    ['Back to (.+)', 'Tilbake til $1'],
    ['(.+): opens in a new tab', '$1: åpnes i en ny fane'],
    ['Generations shown, of (\\d+) in the tree', 'Generasjoner som vises, av $1 i treet'],
    ['A generation older: (.+) \\(→\\)', 'En generasjon eldre: $1 (→)'],
    ['A generation younger: (.+) \\(←\\)', 'En generasjon yngre: $1 (←)'],
    // what a person did at a place, on a map: "born 1790; died 1868", alone or after the place's name
    ['(?:(.+): )?((?:born|baptised|lived|school|worked|served|married|died|buried)(?: \\d[\\d, ]*)?(?:; (?:born|baptised|lived|school|worked|served|married|died|buried)(?: \\d[\\d, ]*)?)*)', function (m) {
      var did = { born: 'født', baptised: 'døpt', lived: 'bodde', school: 'skole', worked: 'arbeidet', served: 'tjenestegjorde', married: 'gift', died: 'død', buried: 'gravlagt' };
      return (m[1] ? m[1] + ': ' : '') + m[2].replace(/[a-z]+/g, function (w) { return did[w] || w; });
    }],
    ['(.+) ([▲▼])', '{$1} $2'],
    // dates the page writes out: "10 November 1868", alone or before a place
    ['((?:c\\. |about )?)(\\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\\d{4})((?:, .*)?)', function (m) {
      var month = { January: 'januar', February: 'februar', March: 'mars', April: 'april', May: 'mai', June: 'juni', July: 'juli', August: 'august', September: 'september',
        October: 'oktober', November: 'november', December: 'desember' }[m[3]];
      return (m[1] ? 'ca. ' : '') + m[2] + '. ' + month + ' ' + m[4] + m[5];
    }],
    ['(\\d+) of (\\d+), (both sides|father\'s side|mother\'s side)(?:; first (\\d+) shown)?', function (m) { return m[1] + ' av ' + m[2] + ', ' + side(m[3]) + (m[4] ? '; de første ' + m[4] + ' vises' : ''); }],
    ['(\\d+) raised, (both sides|father\'s side|mother\'s side)', function (m) { return m[1] + ' meldt, ' + side(m[2]); }],
    ['(\\d+) census pages?, (both sides|father\'s side|mother\'s side)', function (m) { return m[1] + (m[1] === '1' ? ' folketellingsside, ' : ' folketellingssider, ') + side(m[2]); }],
    ['(\\d+) held\\. A picture also appears on the page of each person named in it\\.', '$1 i samlingen. Et bilde vises også på siden til hver person som er navngitt på det.'],
    ['(Father|Mother) of (.+): not in the tree', function (m) { return (m[1] === 'Father' ? 'Far' : 'Mor') + ' til ' + m[2] + ': ikke i treet'; }],
    ['How (.+) is related', 'Hvordan $1 er i slekt'],
    ['(\\d+) of (\\d+) shown', '$1 av $2 vises'],
    // a picture's caption: the date and place before "Connected with" or "In the picture" are the record's own
    ['(.*)\\. (Connected with|In the picture):', function (m) { return m[1] + '. ' + (m[2] === 'Connected with' ? 'Knyttet til' : 'På bildet') + ':'; }],
    ['(\\d+) / (\\d+)', '$1 / $2'],
    ['(Documented|Probable|Family information|Possible): (.+)', '{$1}: {$2}'],
    ['You: (.+)', 'Du: $1'],
    ['You are (.+)\\. Click to change', 'Du er $1. Klikk for å endre'],
    ['You are (.+)\\.', 'Du er $1.'],
    ['(\\d+) facts?', function (m) { return m[1] + (m[1] === '1' ? ' opplysning' : ' opplysninger'); }],
    ['(\\d+) sources?', function (m) { return m[1] + (m[1] === '1' ? ' kilde' : ' kilder'); }],
    ['To (.+)', 'Til $1'],
    ['also (.+)', 'også $1'],
    ['(.+), folio (\\w+), page (\\w+)', '$1, folio $2, side $3'],
    ['(.*)\\. Taken(?:, (.+),)? by', function (m) { return m[1] + '. Tatt' + (m[2] ? ', ' + m[2] + ',' : '') + ' av'; }],
    // what a check found: "mother X born 1786, child born 1790 (4)", "X born 1880,", "father X died 1871, child born 1900"
    ['((?:(father|mother) )?.*?) ?(born|died) (\\d{4})(?:, child born (\\d{4}))?((?: \\(-?\\d+\\))?,?)', function (m) {
      var who = m[1].replace(/^(father|mother)\b/, function (x) { return x === 'father' ? 'far' : 'mor'; });
      return (who ? who + ' ' : '') + (m[3] === 'born' ? 'født ' : 'død ') + m[4] + (m[5] ? ', barn født ' + m[5] : '') + m[6];
    }],
    ['in (\\w+), as written', function (m) {
      var name = { English: 'engelsk', Norwegian: 'norsk', Swedish: 'svensk', Danish: 'dansk', German: 'tysk', French: 'fransk', Dutch: 'nederlandsk', Polish: 'polsk', Ukrainian: 'ukrainsk' }[m[1]];
      return 'på ' + (name || m[1]) + ', som skrevet';
    }],
    ['(\\d+)× great-grandparents', function (m) { return (+m[1] > 2 ? (m[1] - 1) + '× ' : '') + 'tippoldeforeldre'; }],
    ['(\\d+) of (\\d+)', '$1 av $2'],
    ['→ (.+)', '→ {$1}'],
    ['the same name, born (\\d+) and (\\d+)', 'samme navn, født $1 og $2'],
    ['the same name, born (\\d+)', 'samme navn, født $1'],
    ['born (\\d+), died (\\d+)(.*)', 'født $1, død $2$3'],
    ['born (\\d+)', 'født $1'],
    ['Relationships are given from (.+) until you say who you are\\. Showing (.+?)\\. Data exported (.+)\\.',
      function (m) { return 'Slektskap regnes fra ' + m[1] + ' til du sier hvem du er. Viser ' + side(m[2]) + '. Data eksportert ' + m[3] + '.'; }],
    ['Where people are buried or were cremated, gathered by burial ground\\. (.+?)\\. (\\d+) recorded\\.',
      function (m) { return 'Hvor folk er gravlagt eller ble kremert, samlet etter gravsted. ' + side(m[1]) + '. ' + m[2] + ' nedtegnet.'; }],
    ['(both sides|father\'s side|mother\'s side)\\. A name in bold has an entry above\\.', function (m) { return side(m[1]) + '. Et navn i fet skrift har en oppføring over.'; }],
    // under the map: ", born 1801 to 1830. 29 placed in 4 towns" and "; 3 far from the rest, not on the map; ..."
    [', born (\\d+) to (\\d+)\\. (\\d+) placed in (\\d+) towns?', ', født $1 til $2. $3 plassert på $4 steder'],
    ['(?:; \\d+ [a-z, ]+)+', function (m) {
      return m[0].replace(/(\d+) far from the rest, not on the map/, '$1 langt fra resten, ikke på kartet').replace(/(\d+) with no town named/, '$1 uten navngitt sted')
        .replace(/(\d+) with no place recorded/, '$1 uten nedtegnet sted');
    }],
    // years: "c. 1800–c. 1880"
    ['(?:c\\. )?[\\d?]{1,4}(?:–(?:c\\. )?[\\d?]{0,4})?', function (m) { return m[0].replace(/c\. /g, 'ca. '); }],
    // a relationship, in any of the page's patterns
    ['.+', kin]
  ]
  };
})();

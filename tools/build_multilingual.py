"""Build dictionary-backed candidates for the sixteen additional courses.

Run with Python 3.11+. Inputs live in tools/.cache/multilingual. See README.md
for the source releases. The app merges these with its existing course entries.
"""

import gzip
import html
import json
import math
import re
import sqlite3
import struct
import unicodedata
import zipfile
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / 'tools/.cache/multilingual'
DATA = ROOT / 'js/data'
LATIN = ('en', 'it', 'de', 'fr')
LIMIT = 6000
PERSIAN = re.compile(r'[ء-غف-ی\u200c]+(?: [ء-غف-ی\u200c]+){0,3}\Z')
LATIN_WORD = re.compile(r"[^\W\d_]+(?:[-'’ ][^\W\d_]+){0,3}\Z")
HINT = re.compile(r'\([^()]*\)|\[[^\[\]]*\]')
POS = {
    'n': ('Noun', 'Substantiv', 'nom', 'sost', 'loc_nom', 'n.'),
    'v': ('Verb', 'verb', 'loc_verb', 'v.'),
    'adj': ('Adjective', 'Adjektiv', 'adj', 'agg', 'loc_agg', 'adj.'),
    'adv': ('Adverb', 'adv', 'avv', 'loc_avv', 'adv.'),
    'prep': ('Preposition', 'Präposition', 'préposition', 'prep', 'preposition', 'prep.'),
    'conj': ('Conjunction', 'Konjunktion', 'Subjunktion', 'conjonction', 'conjonction_de_coordination', 'cong', 'conj.'),
    'pron': ('Pronoun', 'Pronomen', 'Personalpronomen', 'Demonstrativpronomen', 'Indefinitpronomen',
             'pronom', 'pronom_personnel', 'pronom_démonstratif', 'pronom_indéfini', 'pronome', 'pron.'),
    'det': ('Determiner', 'Article', 'Artikel', 'article_défini', 'article_indéfini', 'article_partitif', 'art', 'det.'),
    'excl': ('Interjection', 'Interjektion', 'interjection', 'inter', 'interj.'),
    'num': ('Numeral', 'Numerale', 'Number', 'adjectif_numéral', 'agg_num', 'num.'),
}
POS_CODES = {name: code for code, names in POS.items() for name in names}
ARTICLES = {
    'it': re.compile(r"^(?:(?:un|uno|una|il|lo|la|i|gli|le|un/una|uno/una) |(?:un|l|un/un)['’])", re.I),
    'fr': re.compile(r"^(?:(?:un|une|le|la|les) |l['’])", re.I),
    'de': re.compile(r'^(?:der|die|das) ', re.I),
}


@dataclass(frozen=True)
class Entry:
    word: str
    pos: str
    meanings: tuple
    score: float


def clean(text):
    return ' '.join(unicodedata.normalize('NFC', text).replace('’', "'").split())


def persian(text):
    text = clean(text.translate(str.maketrans('يكى', 'یکی')))
    return ''.join(c for c in text if not unicodedata.combining(c) and c != 'ـ')


def lemma(text, language, pos=''):
    text = clean(text)
    if language == 'fa':
        return persian(text)
    if pos == 'n' and language in ARTICLES:
        text = ARTICLES[language].sub('', text)
    if pos == 'v' and language == 'en':
        text = re.sub(r'^to ', '', text)
    return text.casefold()


def lexical_word(word):
    return (LATIN_WORD.fullmatch(word) and len(word) <= 55 and (not word.isupper() or word == 'I')
            and (word.isascii() or all('LATIN' in unicodedata.name(c, '') for c in word if c.isalpha())))


def vocabulary(language):
    name = f'words-{language}.js' if language != 'en' else 'words.js'
    module = (DATA / name).read_text(encoding='utf-8').split('export default ', 1)[1].strip().rstrip(';')
    data = json.loads(re.sub(r',\s*\]$', ']', module))
    known = {}
    for index, row in enumerate(data):
        word, gloss = row[:2]
        phonetics, part, level = (row[2], row[4], row[5]) if language == 'en' else row[2:5]
        for pos in part.split('/'):
            known.setdefault((lemma(word, language, pos), pos), (index, word, gloss, phonetics, level))
    return known


def frequencies(language):
    ranks = {}
    for rank, line in enumerate((CACHE / f'{language}_50k.txt').read_text(encoding='utf-8').splitlines()):
        term = line.rsplit(' ', 1)[0].casefold()
        ranks.setdefault(persian(term) if language == 'fa' else clean(term), rank)
    return ranks


def frequency(term, language, ranks):
    rank = ranks[language].get(term)
    if rank is not None:
        return rank
    parts = term.replace('\u200c', ' ').split()
    if len(parts) > 1 and all(part in ranks[language] for part in parts):
        return max(ranks[language][part] for part in parts) + len(parts) * 3000
    return 75000


def direct_dictionary(target, source):
    entries = defaultdict(list)
    path = CACHE / f'{target}-{source}.sqlite3'
    with sqlite3.connect(path.as_uri() + '?mode=ro', uri=True) as db:
        rows = db.execute('''SELECT written_rep, lexentry, sense, trans_list, score, is_good
                             FROM translation
                             WHERE score >= 20 AND written_rep IS NOT NULL AND trans_list IS NOT NULL''')
        for word, lexentry, sense, translations, score, good in rows:
            word = clean(word)
            if not lexical_word(word):
                continue
            pos_name = (lexentry or '').rsplit('__', 2)
            pos = POS_CODES.get(pos_name[-2]) if len(pos_name) > 1 else ''
            if not pos and lexentry:
                continue
            # Omit historical, vulgar and figurative senses from a general study deck.
            if sense and re.search(r'\b(?:obsolete|archaic|vulgar|derogatory|extremely rare|veraltet|péjoratif|désuet|obsoleto)\b', sense, re.I):
                continue
            meanings = tuple(dict.fromkeys(term for raw in translations.split(' | ')
                                           if lexical_word(term := clean(raw))))
            if meanings:
                entries[lemma(word, target, pos)].append(Entry(word, pos, meanings, score if good else score * .5))
    return entries


def persian_dictionary(pair):
    path = CACHE / f'{pair}.zip'
    with zipfile.ZipFile(path) as archive:
        index = archive.read(f'{pair}/{pair}.idx')
        definitions = gzip.decompress(archive.read(f'{pair}/{pair}.dict.dz'))
    entries = defaultdict(list)
    offset = 0
    while offset < len(index):
        end = index.index(0, offset)
        headword = index[offset:end].decode()
        start, size = struct.unpack_from('>II', index, end + 1)
        offset = end + 9
        body = definitions[start:start + size].decode()
        for part, block in re.findall(r'<div><i>([^<]+)</i>(.*?)</div>', body, re.S):
            pos = POS_CODES.get(part)
            if not pos:
                continue
            for rank, item in enumerate(re.split(r'<span style="color:#666666">\d+\.</span>', block)):
                bold = re.search(r'<b>([^<]+)</b>', item)
                if not bold or re.search(r'\b(?:archaic|dated|obsolete|rare|vulgar|Dari|Tajik|dialect)\b', item[:bold.start()], re.I):
                    continue
                meanings = tuple(term for raw in html.unescape(bold[1]).split(',')
                                 if (term := clean(raw)))
                word = persian(headword) if pair == 'fa-en' else clean(headword)
                entries[lemma(word, pair[:2], pos)].append(Entry(word, pos, meanings, 200 - min(rank, 30) * 13))
    return entries


def find_translation(term, target, source, dictionaries, known, ranks, pos=''):
    direct = dictionaries[target, source].get(term, ())
    reverse = dictionaries[source, target]
    top = None
    best = -math.inf
    for entry in direct:
        if pos and entry.pos and pos != entry.pos:
            continue
        part = entry.pos or pos
        if not part:
            continue
        metadata = known[target].get((term, part))
        if metadata and part != 'n' and entry.word != clean(metadata[1]):
            continue
        if not metadata and entry.word[0].isupper() and (target != 'de' or part != 'n') and entry.word not in ('I', 'Sie'):
            continue
        for index, meaning in enumerate(entry.meanings):
            word = lemma(meaning, source, part)
            # Give extra weight to a translation independently listed in the other direction.
            reverse_match = any(back.pos == part and any(lemma(v, target, part) == term for v in back.meanings)
                                for back in reverse.get(word, ()) if back.score >= 40)
            score = (entry.score + 30 * reverse_match + 20 * bool(metadata)
                     - index * 7 - math.log10(1 + frequency(word, source, ranks)) * 9)
            if score > best:
                top = (entry, meaning, part, metadata, reverse_match)
                best = score
    return top


def level_for(rank):
    return 'a1' if rank < 1200 else 'a2' if rank < 3200 else 'b1' if rank < 6500 else 'b2'


def display_translation(meaning, source, pos, known):
    equivalent = known[source].get((lemma(meaning, source, pos), pos))
    return equivalent[1] if equivalent and pos == 'n' else meaning


def latin_course(source, target, dictionaries, known, ranks):
    candidates = []
    preferred_pos = {}
    for term, pos in known[target]:
        if pos:
            preferred_pos.setdefault(term, pos)
    for term in dictionaries[target, source]:
        match = find_translation(term, target, source, dictionaries, known, ranks, preferred_pos.get(term, ''))
        if not match:
            continue
        entry, meaning, pos, metadata, reciprocal = match
        rank = frequency(term, target, ranks)
        if not metadata and (rank == 75000 or (entry.score < 55 and not reciprocal)):
            continue
        order, word, _, ipa, level = metadata or (rank, entry.word, '', '', level_for(rank))
        candidates.append(((min(rank, order + 150), not reciprocal, term),
                           [word, display_translation(meaning, source, pos, known), level, pos, ipa]))
    return [row for _, row in sorted(candidates)[:LIMIT + 250]]


def persian_course(source, dictionaries, known, ranks, persian_english, english_persian):
    candidates = defaultdict(list)
    # Reversing an original teaching translation retains an attested bilingual sense.
    for (term, pos), (index, word, gloss, _, level) in known[source].items():
        if not pos:
            continue
        for slot, piece in enumerate(re.split(r'[,،;؛/]', gloss)):
            # Skip notes instead of silently reversing a translation whose meaning is qualified.
            if HINT.search(piece):
                continue
            translation = persian(piece)
            if PERSIAN.fullmatch(translation) and len(translation) <= 44:
                candidates[translation].append((0, index + 180 * slot, word, pos, 'c1' if level == 'ac' else level))

    # Supplement the direct pairs with Persian Wiktionary's English equivalents.
    # For a third language, require a matching part of speech and an attested reverse link.
    for word, entries in persian_english.items():
        if not PERSIAN.fullmatch(word) or len(word) > 44:
            continue
        rank = frequency(word, 'fa', ranks)
        if rank == 75000:
            continue
        for entry in entries:
            if entry.score < 145:
                continue
            for index, english in enumerate(entry.meanings):
                if not lexical_word(english) or len(english) > 40:
                    continue
                term = lemma(english, 'en', entry.pos)
                attested = any(back.pos == entry.pos and any(persian(t) == word for t in back.meanings)
                               for back in english_persian.get(term, ()))
                if source == 'en':
                    meaning = term if entry.pos == 'v' else english
                else:
                    match = find_translation(term, 'en', source, dictionaries, known, ranks, entry.pos)
                    if not match or (not match[-1] and not attested):
                        continue
                    _, meaning, _, _, _ = match
                    meaning = display_translation(meaning, source, entry.pos, known)
                candidates[word].append((1 if attested else 2, rank + index * 50 - entry.score, meaning, entry.pos, level_for(rank)))

    ranked = []
    for word, choices in candidates.items():
        # The subtitle frequency of «منو» is dominated by the colloquial object pronoun.
        if word == 'منو':
            continue
        evidence, estimate, meaning, pos, level = min(choices)
        rank = frequency(word, 'fa', ranks)
        order = min(rank, estimate + 2200) if evidence == 0 else rank + evidence * 1200
        ranked.append(((order, evidence, word), [word, meaning, level, pos, '']))
    return [row for _, row in sorted(ranked)[:LIMIT + 250]]


def main():
    known = {code: vocabulary(code) for code in LATIN}
    ranks = {code: frequencies(code) for code in ('fa', *LATIN)}
    dicts = {(target, source): direct_dictionary(target, source)
             for target in LATIN for source in LATIN if source != target}
    persian_english = persian_dictionary('fa-en')
    english_persian = persian_dictionary('en-fa')
    decks = {}
    for source in LATIN:
        for target in ('fa', *LATIN):
            if source != target:
                pair = f'{source}-{target}'
                decks[pair] = (persian_course(source, dicts, known, ranks, persian_english, english_persian)
                               if target == 'fa' else latin_course(source, target, dicts, known, ranks))
                if len(decks[pair]) < LIMIT:
                    raise ValueError(f'{pair}: only {len(decks[pair])} dictionary-backed entries, expected {LIMIT}')
                print(pair, len(decks[pair]))
    output = DATA / 'expanded-courses.js'
    staged = CACHE / output.name
    with staged.open('w', encoding='utf-8', newline='\n') as file:
        file.write('// Generated by tools/build_multilingual.py. See README.md for data sources.\n')
        file.write('// Each row: target word, source meaning, study level, part of speech, IPA.\nexport default {\n')
        for pair, rows in decks.items():
            file.write(f'  "{pair}": [\n')
            for row in rows:
                file.write('    ' + json.dumps(row, ensure_ascii=False, separators=(',', ':')) + ',\n')
            file.write('  ],\n')
        file.write('};\n')
    staged.replace(output)


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""يبني book.html النهائي: CSS و JS مدمجين في صفحة واحدة (طلب واحد)."""
import pathlib
root = pathlib.Path(__file__).parent
src = (root / 'book.src.html').read_text(encoding='utf-8')
fonts = (root / 'assets/fonts.css').read_text(encoding='utf-8').replace("url('fonts/", "url('assets/fonts/")
styles = (root / 'assets/styles.css').read_text(encoding='utf-8')
trips = (root / 'assets/trips.js').read_text(encoding='utf-8')
book = (root / 'assets/book.js').read_text(encoding='utf-8')
out = src
out = out.replace('<link rel="stylesheet" href="assets/fonts.css" media="print" onload="this.media=\'all\'">', '<style>%s</style>' % fonts)
out = out.replace('<link rel="stylesheet" href="assets/styles.css" media="print" onload="this.media=\'all\'">', '<style>%s</style>' % styles)
out = out.replace('<noscript><link rel="stylesheet" href="assets/fonts.css"><link rel="stylesheet" href="assets/styles.css"></noscript>', '')
out = out.replace('<script src="assets/trips.js" defer></script>', '<script defer>%s</script>' % trips)
out = out.replace('<script src="assets/book.js" defer></script>', '<script defer>%s</script>' % book)
assert 'assets/styles.css' not in out and 'assets/book.js' not in out, 'inlining failed'
(root / 'book.html').write_text(out, encoding='utf-8')
print('book.html built:', len(out.encode('utf-8')), 'bytes')

"""Bundle the casino as one offline HTML file with all images, fonts and licenses."""
import base64
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parent
output = root / 'dist'
output.mkdir(exist_ok=True)

def asset(file):
    mime = {'.woff2':'font/woff2', '.webp':'image/webp'}[file.suffix]
    return 'data:' + mime + ';base64,' + base64.b64encode(file.read_bytes()).decode()

def include_css(match):
    css = (root / match[1]).read_text(encoding='utf-8')
    css = re.sub(r'url\((assets/[^)]+)\)', lambda m: 'url(' + asset(root / m[1]) + ')', css)
    return '<style>\n' + css + '\n</style>'

def include_script(match):
    script = (root / match[1]).read_text(encoding='utf-8')
    script = re.sub(r'</script', lambda m: '<\\/' + m.group(0)[2:], script, flags=re.IGNORECASE)
    if match[1] == 'main.js':
        images = {
            p.stem: base64.b64encode(p.read_bytes()).decode()
            for p in sorted((root/'assets').glob('*.webp')) if p.stem != 'avatar'
        }
        script = '"use strict";\nwindow.luckyArt = ' + json.dumps(images) + ';\n' + script
    return '<script>\n' + script + '\n</script>'

html = (root/'index.html').read_text(encoding='utf-8')
html = re.sub(r'<link rel="stylesheet" href="([^"]+)"\s*/?>', include_css, html)
html = re.sub(r'<script src="([^"]+)"></script>', include_script, html)
icons = (root/'icons.svg').read_text(encoding='utf-8').replace('<svg ', '<svg aria-hidden="true" style="position:absolute;width:0;height:0" ')
html = html.replace('<body>', '<body>\n' + icons)
html = html.replace('assets/avatar.webp',asset(root/'assets/avatar.webp'))
licenses = '\n'.join(p.read_text(encoding='utf-8') for p in sorted((root/'assets').glob('*-license.txt')))
html = html.replace('</body>', '<script type="text/plain" id="licenses">' + licenses + '</script>\n</body>')
(output/'Lucky8-3D.html').write_text(html, encoding='utf-8')

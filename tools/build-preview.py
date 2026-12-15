import pathlib
root = pathlib.Path(__file__).resolve().parent.parent
html = (root/'index.html').read_text()
css = (root/'css/style.css').read_text()
engine = (root/'js/engine.js').read_text()
app = (root/'js/app.js').read_text()
html = html.replace('<link rel="stylesheet" href="css/style.css">', '<style>\n'+css+'\n</style>')
html = html.replace('<script src="js/engine.js"></script>', '<script>\n'+engine+'\n</script>')
html = html.replace('<script src="js/app.js"></script>', '<script>\n'+app+'\n</script>')
out = pathlib.Path.home()/'workspace/your_files/radar-sonoro-v10.html'
out.write_text(html)
print(out, len(html))

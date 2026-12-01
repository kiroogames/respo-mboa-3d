"""Convertit en WebP les images d'un GLB (EXT_texture_webp) et réécrit le binaire ; utilisé par compress-city.mjs.
Usage : python -I scripts/city_webp.py entree.glb sortie.glb [seuil_octets] [qualite]"""
import io, json, struct, sys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
threshold = int(sys.argv[3]) if len(sys.argv) > 3 else 300_000
quality = int(sys.argv[4]) if len(sys.argv) > 4 else 88
data = open(src, 'rb').read()
json_len = struct.unpack_from('<I', data, 12)[0]
doc = json.loads(data[20:20 + json_len])
bin_start = 20 + json_len + 8
binary = data[bin_start:bin_start + struct.unpack_from('<I', data, 20 + json_len)[0]]
views = doc['bufferViews']
chunks = [binary[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in views]
converted = set()
for index, image in enumerate(doc.get('images', [])):
    view = image.get('bufferView')
    if view is None or views[view]['byteLength'] < threshold:
        continue
    picture = Image.open(io.BytesIO(chunks[view]))
    has_alpha = picture.mode in ('RGBA', 'LA') or 'transparency' in picture.info
    if has_alpha:
        picture = picture.convert('RGBA')
        if picture.getchannel('A').getextrema() == (255, 255):
            picture, has_alpha = picture.convert('RGB'), False
    else:
        picture = picture.convert('RGB')
    out = io.BytesIO()
    picture.save(out, 'WEBP', quality=quality, method=6)
    print(f"{image.get('name')}: {picture.size} {'alpha' if has_alpha else 'opaque'} {len(chunks[view])/1e6:.2f} -> {out.tell()/1e6:.2f} Mo")
    chunks[view] = out.getvalue()
    image['mimeType'] = 'image/webp'
    converted.add(index)
for texture in doc.get('textures', []):
    if texture.get('source') in converted:
        texture.setdefault('extensions', {})['EXT_texture_webp'] = {'source': texture.pop('source')}
if converted:
    for key in ('extensionsUsed', 'extensionsRequired'):
        doc.setdefault(key, [])
        if 'EXT_texture_webp' not in doc[key]:
            doc[key].append('EXT_texture_webp')
packed = bytearray()
for view, chunk in zip(views, chunks):
    packed += b'\0' * (-len(packed) % 4)
    view['byteOffset'] = len(packed)
    view['byteLength'] = len(chunk)
    packed += chunk
packed += b'\0' * (-len(packed) % 4)
doc['buffers'][0]['byteLength'] = len(packed)
text = json.dumps(doc, separators=(',', ':'), ensure_ascii=False).encode()
text += b' ' * (-len(text) % 4)
total = 12 + 8 + len(text) + 8 + len(packed)
with open(dst, 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, total))
    f.write(struct.pack('<II', len(text), 0x4E4F534A)); f.write(text)
    f.write(struct.pack('<II', len(packed), 0x004E4942)); f.write(packed)
print(f'{len(data)/1e6:.2f} -> {total/1e6:.2f} Mo')

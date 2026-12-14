"""Build Blockbench models through the Blockbench MCP plugin (jasonjgardner/blockbench-mcp-plugin, http://localhost:3000/bb-mcp).
Textures named my_* are drawn by the scripts and stay in the .bbmodel; any other name is a block texture of the installed game:
Blockbench gets a local copy (data/mc/block, from the running app), the saved file keeps only the name."""
import base64, io, json, os, pathlib, urllib.request

OUT = pathlib.Path(__file__).resolve().parent
CACHE = OUT.parent.parent / 'data' / 'mc' / 'block'
APP = os.environ.get('APP', 'http://localhost:8417')
MY = {}        # my_* textures: name -> function returning a PIL image
PROPS = {}     # model name -> (function, arguments)


def my(f): MY['my_' + f.__name__] = f; return f

def prop(*variants):
    """@prop() def name(p)  |  @prop(dict(id=..., args...)) def kind(p, args...) -> kind_id"""
    def deco(f):
        for v in variants or [{}]:
            v = dict(v); i = v.pop('id', None); PROPS[f.__name__ + (f'_{i}' if i else '')] = (f, v)
        return f
    return deco

W = lambda c: f'{c}_wool'
C = lambda c: f'{c}_concrete'


class BB:
    URL = 'http://localhost:3000/bb-mcp'

    def __init__(s):
        s.n = 0; s.sid = None
        s.rpc('initialize', {'protocolVersion': '2025-03-26', 'capabilities': {}, 'clientInfo': {'name': 'build.py', 'version': '1'}})
        s.rpc('notifications/initialized', note=True)
        if not (json.loads(s.call('get_capabilities')).get('project') or {}).get('name', '').startswith('vtuber_'): s.call('create_project', name='vtuber_props', format='free')
        s.tex = {t['name'] for t in json.loads(s.call('list_textures'))} if '"' in s.call('list_textures') else set()

    def rpc(s, method, params=None, note=False):
        body = {'jsonrpc': '2.0', 'method': method}
        if params is not None: body['params'] = params
        if not note: s.n += 1; body['id'] = s.n
        head = {'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream'}
        if s.sid: head['Mcp-Session-Id'] = s.sid
        r = urllib.request.urlopen(urllib.request.Request(s.URL, json.dumps(body).encode(), head), timeout=60)
        s.sid = r.headers.get('Mcp-Session-Id') or s.sid
        if note: return
        for line in r if 'event-stream' in r.headers.get('Content-Type', '') else [b'data:' + r.read()]:
            if line.startswith(b'data:'):
                d = json.loads(line[5:])
                if d.get('id') == s.n:
                    if 'error' in d: raise RuntimeError(d['error'])
                    return d['result']

    def call(s, tool, **args):
        r = s.rpc('tools/call', {'name': tool, 'arguments': args})
        text = ''.join(c.get('text', '') for c in r['content'])
        if r.get('isError'): raise RuntimeError(f'{tool}: {text[:1500]}')
        return text

    def texture(s, name):
        if name in s.tex: return
        if name.startswith('my_'):
            im = MY[name](); b = io.BytesIO(); im.save(b, 'png')
            data, size = 'data:image/png;base64,' + base64.b64encode(b.getvalue()).decode(), im.size
        else:
            f = CACHE / f'{name}.png'
            if not f.exists(): urllib.request.urlopen(f'{APP}/api/mc/block/{name}.png').read()   # the app caches it there
            data, size = f.as_posix(), (16, 16)
        s.call('create_texture', name=name, data=data, uv_width=size[0], uv_height=size[1]); s.tex.add(name)


r3 = lambda v: [round(float(x), 3) for x in v]
LOG = ('_log', '_stem')


class P:
    """A prop. Coordinates are Blockbench units = skin pixels; +Z is the front."""
    def __init__(s, name): s.name = name; s.cubes = []; s.groups = []; s.g = None

    def group(s, name, origin, rot=(0, 0, 0)): s.groups.append(dict(name=name, origin=r3(origin), rotation=r3(rot))); s.g = name; return s

    def box(s, tex, x0, y0, z0, x1, y1, z1, rot=None, org=None, skip='', ax=None, turn=0, loc=False, uv=None, **faces):
        """tex on every face, 1 pixel per unit, lined up with the model's coordinates (loc: with the face's corner).
        ax: logs lie along this axis. turn: 90 turns the texture. Faces: up='tex' or up=('tex', [u1, v1, u2, v2]) or None (no face)."""
        x0, x1 = sorted((x0, x1)); y0, y1 = sorted((y0, y1)); z0, z1 = sorted((z0, z1))
        if ax is None and tex.endswith(LOG): ax = 'y'
        F = {}
        for f in ('north', 'south', 'east', 'west', 'up', 'down'):
            t = faces.get(f, tex)
            if t is None or f in skip.split(): F[f] = dict(uv=[0, 0, 1, 1], texture=None); continue
            w, h = (x1 - x0, y1 - y0) if f in ('north', 'south') else (z1 - z0, y1 - y0) if f in ('east', 'west') else (x1 - x0, z1 - z0)
            if isinstance(t, tuple): F[f] = dict(uv=r3(t[1]), texture=t[0]); continue
            cap = ax and f in {'x': ('east', 'west'), 'y': ('up', 'down'), 'z': ('north', 'south')}[ax]
            if cap and t == tex and t.endswith(LOG): t += '_top'
            u, v = {'north': (-x1, -y1), 'south': (x0, -y1), 'east': (-z1, -y1), 'west': (z0, -y1), 'up': (x0, z0), 'down': (x0, -z1)}[f]
            q = turn
            if ax and not cap and t.endswith(LOG) and (ax == 'x' or (ax == 'z' and f in ('east', 'west'))): q = 90
            if q in (90, 270): w, h = h, w; u, v = v, u
            u, v = (0, 0) if loc else (u % 16, v % 16)
            F[f] = dict(uv=r3((u, v, u + w, v + h)), texture=t, rotation=q)
        for f, rect in (uv or {}).items(): F[f]['uv'] = r3(rect)
        el = {'from': r3((x0, y0, z0)), 'to': r3((x1, y1, z1))}
        if rot: el.update(rotation=r3(rot), origin=r3(org or ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)))
        s.cubes.append(dict(el=el, faces=F, g=s.g)); return s

    def plane(s, tex, x0, y0, x1, y1, z, rect, **k):
        """Upright picture facing +Z (seen from behind too when its texture has holes)."""
        return s.box(tex, x0, y0, z, x1, y1, z, skip='north east west up down', south=(tex, rect), **k)

    def cross(s, tex, x, y, z, rect=(0, 0, 16, 16)):
        w, h = rect[2] - rect[0], rect[3] - rect[1]
        for a in (45, -45): s.plane(tex, x - w / 2, y, x + w / 2, y + h, z, rect, rot=(0, a, 0), org=(x, y, z))
        return s

    def move(s, dx, dy, dz):
        for c in s.cubes:
            for q in ('from', 'to', 'origin'):
                if q in c['el']: c['el'][q] = r3(v + d for v, d in zip(c['el'][q], (dx, dy, dz)))
        return s

    def scale(s, k, x, y, z):
        for c in s.cubes:
            for q in ('from', 'to', 'origin'):
                if q in c['el']: c['el'][q] = r3(b + (v - b) * k for v, b in zip(c['el'][q], (x, y, z)))
        return s

    def save(s, bb):
        for c in s.cubes:
            for f in c['faces'].values():
                if f['texture']: bb.texture(f['texture'])
        root = 'prop_' + s.name
        bb.call('add_group', name=root)
        for g in s.groups: bb.call('add_group', **g, parent=root)
        for gname in [None] + [g['name'] for g in s.groups]:
            cs = [c for c in s.cubes if c['g'] == gname]
            if not cs: continue
            made = json.loads(bb.call('place_cube', group=gname or root, faces=False, elements=[dict(c['el'], name=f'{s.name}_{i}') for i, c in enumerate(cs)]))
            for c, m in zip(cs, made): bb.call('set_cube_uv', id=m.rsplit(' ', 1)[1], faces=c['faces'])
        j = json.loads(json.loads(bb.call('export_model', codec_id='project', max_content_length=2000000))['content'])
        bb.call('remove_element', id=root)
        # Only this prop, only its textures, and none of the game's pixels or this computer's paths.
        used = sorted({f['texture'] for e in j['elements'] for f in e['faces'].values() if f.get('texture') is not None})
        T = [{k: t[k] for k in ('name', 'uuid', 'id', 'width', 'height', 'uv_width', 'uv_height', 'source') if k in t and (k != 'source' or t['name'].startswith('my_'))} for t in (j['textures'][i] for i in used)]
        E = [{k: e[k] for k in ('name', 'uuid', 'type', 'from', 'to', 'origin', 'rotation', 'faces', 'box_uv', 'autouv') if k in e} for e in j['elements']]
        for e in E:
            for f in e['faces'].values():
                if f.get('texture') is not None: f['texture'] = used.index(f['texture'])
        G = [{k: g[k] for k in ('name', 'uuid', 'origin', 'rotation') if k in g} for g in j['groups']]
        assert len(E) == len(s.cubes), (s.name, len(E), len(s.cubes))
        out = dict(meta=j['meta'], name=s.name, resolution=j['resolution'], elements=E, groups=G, outliner=j['outliner'], textures=T)
        (OUT / f'{s.name}.bbmodel').write_text(json.dumps(out, separators=(',', ':')), encoding='utf-8')
        print(f'{s.name}: {len(E)} cubes, {len(T)} textures')

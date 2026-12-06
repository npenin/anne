#!/usr/bin/env python3
"""Outils du skill recette-moule. A lancer depuis n'importe ou dans le depot.

  mold.py moule <nom | id | url>           contenance, photo et recettes verifiees d'un moule
  mold.py estimer --eau ML | --diametre D --hauteur H | --longueur L --largeur l --hauteur H
  mold.py cible <famille> --cl CL [--nb N] poids de preparation a viser et temps de cuisson indicatif
  mold.py verifier <recette.json> <famille> [--cl CL] [--nb N]
"""
import argparse,glob,json,math,os,re,sys,unicodedata
ROOT=os.path.dirname(os.path.abspath(__file__)).split('/.claude/')[0]
# g de preparation crue par ml de contenance. gateau..pain : medianes des recettes verifiees du depot.
FILL={'gateau':.64,'muffin':.64,'sale':.68,'fondant':.65,'financier':.65,'pain':.55,'flan':.80,
      'madeleine':.78,'cannele':.95,'creme':1.0,'mousse':.72}
SANS_FOUR={'creme','mousse'}
COEF_TEMPS={'fondant':.85,'financier':.8,'flan':1.2}
# contenances (nb, cl par empreinte) quand la fiche du site est absente ou fausse
CORRECTIONS={'8555':(12,9),'8728':(3,52),'4364':(1,130),'8277':(1,125)}
MOULES=json.load(open(f'{ROOT}/data/moules-guy-demarle.json',encoding='utf8'))['moules']

def fold(s): return re.sub(r'[^a-z0-9]+',' ',unicodedata.normalize('NFKD',s.lower()).encode('ascii','ignore').decode()).strip()
def mold_id(url):
    m=re.search(r'/(\d+)-[^/]*\.html',url or ''); return m[1] if m else None
def recettes():
    for f in sorted(glob.glob(f'{ROOT}/recettes/*.json')):
        try: yield f,json.load(open(f,encoding='utf8'))
        except ValueError: print('JSON illisible :',f,file=sys.stderr)

def capacite(m):
    """(nb empreintes, cl par empreinte, source) ou None"""
    if m['id'] in CORRECTIONS: return (*CORRECTIONS[m['id']],'corrigee ou estimee')
    nb=m['nb_empreintes'] if isinstance(m['nb_empreintes'],int) else 1
    cell,tot=m['contenance_empreinte_cl'],m['contenance_totale_cl']
    if cell and 'incoherente' not in (m.get('remarques') or ''): return nb,cell,'fiche'
    if tot: return nb,round(tot/nb,1),'fiche (totale)'
    L,l,d,h=(m.get(f'empreinte_{k}_cm') for k in('longueur','largeur','diametre','profondeur'))
    num=lambda x:isinstance(x,(int,float))
    if num(h) and num(d): return nb,round(math.pi*(d/2)**2*h*.7/10,1),'estimee depuis les dimensions'
    if num(h) and num(L) and num(l): return nb,round(L*l*h*.55/10,1),'estimee depuis les dimensions'

# ---- poids approximatif d'un ingredient au format des recettes
def nombre(q):
    q=str(q).replace(',','.').split('+')[0].strip()
    m=re.match(r'^(\d+)\s*/\s*(\d+)',q)
    if m: return int(m[1])/int(m[2])
    m=re.match(r'^([\d.]+)(?:\s+(\d)/(\d))?(?:\s*-\s*([\d.]+))?',q)
    if not m: return 0
    v=float(m[1])
    if m[2]: v+=int(m[2])/int(m[3])
    if m[4]: v=(v+float(m[4]))/2
    return v
def poids(t):
    q=nombre(t.get('quantity','')); u=(t.get('unit') or '').lower().strip(); a=u+' '+(t.get('name') or '').lower()
    if not q: return 0
    if u in('g','gr'): return q
    if u=='kg': return q*1000
    if u=='cl': return q*10
    if u=='ml': return q
    if re.search(r'œuf|oeuf',a): return q*(18 if 'jaune' in a else 31 if 'blanc' in a else 50)
    if 'pot' in u: return q*(125 if re.search('yaourt|lait',a) else 80 if re.search('farine|maïzena',a) else 110 if 'sucre' in a else 105)
    if u.startswith(('c-à-s','c à s')): return q*13
    if u.startswith(('c-à-c','c à c','c.à.c')): return q*4
    if u.startswith('sachet'): return q*(11 if 'levure' in a else 8)
    if 'zeste' in a and 'jus' in a: return q*(90 if 'orange' in a and 'citron' not in a else 45)
    for mot,g in [('yaourt',125),('zeste',3),('citron',45),('orange',90),('banane',110),('pomme',150),('poire',150),('abricot',40),('framboise',4)]:
        if mot in a: return q*g
    return 0

def temps(cl):
    for lim,r in [(3,(10,12)),(6,(12,15)),(10,(15,18)),(15,(18,22)),(25,(22,27)),(60,(28,33)),(120,(33,38)),(200,(38,45)),(300,(45,52))]:
        if cl<=lim: return r
    return (50,60)

def cmd_moule(a):
    q=a.requete; qid=mold_id(q) or (q if q.isdigit() else None)
    mots=fold(q).split()
    found=[m for m in MOULES if m['id']==qid] if qid else [m for m in MOULES if all(w in fold(m['nom']).split() or w.rstrip('s') in fold(m['nom']) for w in mots)]
    if not found: sys.exit("Aucun moule trouve dans data/moules-guy-demarle.json : le traiter comme un moule inconnu.")
    if len(found)>6:
        for m in found: print(m['id'],m['nom'])
        sys.exit(f"{len(found)} moules : preciser la recherche.")
    tous=list(recettes())
    for m in found:
        c=capacite(m)
        print(f"\n[{m['id']}] {m['nom']}")
        print(f"  contenance : {c[0]} x {c[1]} cl = {round(c[0]*c[1],1)} cl ({c[2]})" if c else "  contenance : INCONNUE")
        for k,v in m.items():
            if k.endswith('_cm') and v is not None: print(f"  {k} : {v}")
        if m.get('remarques'): print('  remarques :',m['remarques'])
        existantes=[r['mold'] for _,r in tous if mold_id((r.get('mold') or {}).get('url'))==m['id'] and r['mold'].get('picture','').startswith('https://boutique')]
        mo=existantes[0] if existantes else dict(name=m['nom'],picture=m.get('image',''),url=m['url'])
        print('  champ "mold" :',json.dumps(mo,ensure_ascii=False))
        memes=[(f,r) for f,r in tous if mold_id((r.get('mold') or {}).get('url'))==m['id']]
        verif=[(f,r) for f,r in memes if r.get('draft') is not True]
        print(f"  recettes sur ce moule : {len(verif)} verifiees, {len(memes)-len(verif)} brouillons")
        for f,r in verif:
            t=re.search(r'(\d{3})\s*°',r.get('steps',''))
            ratio=f"{sum(map(poids,r['toppings']))/(c[0]*c[1]*10):.2f} g/ml" if c else ''
            print(f"    [verifiee] {os.path.relpath(f,ROOT)} | {t[1]+' °C' if t else '?'} {r.get('cooktime')} min | pour {r.get('for')} | {ratio}")
        for f,r in memes:
            if r.get('draft') is True: print(f"    [brouillon] {r['title']}")

def cmd_estimer(a):
    if a.eau: v,src=a.eau,'mesure a l\'eau'
    elif a.diametre and a.hauteur: v,src=math.pi*(a.diametre/2)**2*a.hauteur*.8,'cylindre x 0,8'
    elif a.longueur and a.largeur and a.hauteur: v,src=a.longueur*a.largeur*a.hauteur*.75,'pave x 0,75'
    else: sys.exit('Donner --eau, ou --diametre et --hauteur, ou --longueur --largeur --hauteur.')
    print(f"environ {v/10:.1f} cl par empreinte ({src})")

def cmd_cible(a):
    tot=a.cl*a.nb; g=tot*10*FILL[a.famille]
    print(f"preparation a viser : {g:.0f} g au total, {g/a.nb:.0f} g par empreinte ({FILL[a.famille]} g/ml)")
    if a.famille in SANS_FOUR: print('pas de cuisson au four')
    elif a.famille=='cannele': print('cuisson : suivre les cannelés verifies ou brouillons du depot (190-200 °C)')
    else:
        x,y=temps(a.cl); k=COEF_TEMPS.get(a.famille,1)
        print(f"temps indicatif : {x*k:.0f}-{y*k:.0f} min (les recettes verifiees du meme moule priment)")

def cmd_verifier(a):
    r=json.load(open(a.fichier,encoding='utf8')); err=[]; warn=[]
    for k in('title','slug','private','draft','toppings','accessories','steps','for','preptime','resttime','cooktime','cover','gallery','mold'):
        if k not in r: err.append(f'champ manquant : {k}')
    if r.get('draft') is not True: err.append('draft doit valoir true (recette non testee)')
    if r.get('slug')!=os.path.basename(a.fichier)[:-5]: err.append('slug different du nom de fichier')
    autres=[f for f,x in recettes() if x.get('title')==r.get('title') and os.path.abspath(f)!=os.path.abspath(a.fichier)]
    if autres: err.append(f'titre deja utilise : {autres[0]}')
    for t in r.get('toppings',[]):
        if not all(isinstance(t.get(k),str) for k in('quantity','unit','name')): err.append(f'ingredient mal forme : {t}')
        if re.search(r'^(œufs?|oeufs?)$',t.get('unit','').lower()) and not t['quantity'].isdigit(): err.append(f"oeufs non entiers : {t['quantity']}")
    if not all(r.get('mold',{}).get(k) for k in('name','picture','url')): warn.append('mold : nom, photo ou lien manquant')
    mid=mold_id(r.get('mold',{}).get('url'))
    m=next((m for m in MOULES if m['id']==mid),None)
    c=(a.nb,a.cl) if a.cl else (capacite(m) if m else None)
    if c:
        w=sum(map(poids,r.get('toppings',[]))); ratio=w/(c[0]*c[1]*10); cible=FILL[a.famille]
        print(f"preparation : {w:.0f} g pour {c[0]*c[1]:.1f} cl = {ratio:.2f} g/ml (cible {cible})")
        if abs(ratio-cible)>.12*cible: warn.append('remplissage a plus de 12 % de la cible (normal si garnitures hors pate)')
    else: warn.append('contenance inconnue : passer --cl et --nb')
    ignores=[t['name'] or t['unit'] for t in r.get('toppings',[]) if nombre(t.get('quantity'))and not poids(t)]
    if ignores: print('non peses :',', '.join(ignores))
    for e in err: print('ERREUR :',e)
    for w_ in warn: print('attention :',w_)
    if not err: print('format valide')
    sys.exit(1 if err else 0)

p=argparse.ArgumentParser(description=__doc__,formatter_class=argparse.RawDescriptionHelpFormatter)
s=p.add_subparsers(required=True)
x=s.add_parser('moule'); x.add_argument('requete'); x.set_defaults(f=cmd_moule)
x=s.add_parser('estimer'); x.set_defaults(f=cmd_estimer)
for n in('eau','diametre','longueur','largeur','hauteur'): x.add_argument('--'+n,type=float)
x=s.add_parser('cible'); x.add_argument('famille',choices=FILL); x.add_argument('--cl',type=float,required=True); x.add_argument('--nb',type=int,default=1); x.set_defaults(f=cmd_cible)
x=s.add_parser('verifier'); x.add_argument('fichier'); x.add_argument('famille',choices=FILL); x.add_argument('--cl',type=float); x.add_argument('--nb',type=int,default=1); x.set_defaults(f=cmd_verifier)
a=p.parse_args(); a.f(a)

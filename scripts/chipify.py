import re,sys,glob
def hue(c):
    for names,h in ((('amber','orange','yellow','bronze'),'gold'),(('emerald','green','teal','lime'),'jade'),(('red',),'ruby'),(('blue','indigo','sky','cyan','violet','purple'),'sky'),(('pink','rose','fuchsia'),'rose'),(('slate','gray','zinc','luxe','black','white'),'ink')):
        if any(re.search(r'(?:text|bg)-'+n+r'\b',c) for n in names): return h
    return 'gold'
KEEP=re.compile(r'^(absolute|relative|fixed|top-|bottom-|left-|right-|-?top|inset|z-|shrink-0|-?m[trblxy]?-|self-|order-|col-|row-|pointer-events|select-|cursor-|max-w|w-|truncate|hidden|md:|lg:|sm:)')
DROP=re.compile(r'^(p[xylrtb]?-|rounded|text-\[|text-(xs|sm|slate|amber|emerald|green|red|blue|indigo|pink|white|luxe|bronze|orange|yellow|sky|teal|purple|violet|rose|black|gray)|bg-|border|font-|uppercase|tracking-|dark:|hover:|shadow|backdrop|whitespace|inline-|flex|items-|gap-|justify-|block|h-|leading|transition|min-w)')
n=0
def conv(cls):
    toks=cls.split()
    if not any(re.match(r'text-\[(8|9|10)px\]',t) for t in toks): return None
    if not any(t.startswith('rounded-') for t in toks): return None
    if not any(re.match(r'px-(1.5|2|2.5|3)$',t) for t in toks): return None
    if not any(re.match(r'py-(0.5|1)$',t) for t in toks): return None
    if not any(t.startswith('bg-') or t.startswith('border') for t in toks): return None
    if any(t in ('cursor-pointer',) or t.startswith('hover:') for t in toks): return None
    glass = any(re.match(r'bg-(slate-900|black)',t) for t in toks) or 'backdrop-blur-md' in toks
    keep=[t for t in toks if KEEP.match(t) and not DROP.match(t)]
    h='glass' if glass else hue(cls)
    base='chip chip-'+h if h!='gold' else 'chip'
    return ' '.join([base]+keep)
for f in glob.glob('src/*.tsx'):
    s=open(f,encoding='utf-8').read(); o=s
    def rep(m):
        global n
        tag,q,body=m.group(1),m.group(2),m.group(3)
        c=conv(body)
        if c is None: return m.group(0)
        n+=1; return f'<{tag} className={q}{c}{q}'
    s=re.sub(r'<(span|div) className=(")([^"]*)"',rep,s)
    # clases dentro de plantillas con variantes de color no se tocan aqui
    if s!=o: open(f,'w',encoding='utf-8').write(s); print(f)
print('chips convertidos:',n)

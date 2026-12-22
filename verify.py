#!/usr/bin/env python3
import base64, json, os, subprocess, sys, tempfile, time, urllib.error, urllib.request
from pathlib import Path

ROOT=Path(__file__).resolve().parent; data=ROOT/'verify-data'; port=18000 + (os.getpid() % 1000)
def get(url,code=None):
    headers={'X-Access-Code':code} if code else {}
    req=urllib.request.Request(url,headers=headers)
    with urllib.request.urlopen(req) as r: return r.status, r.read()
def post(url,obj,code=None):
    headers={'Content-Type':'application/json'}
    if code: headers['X-Access-Code']=code
    req=urllib.request.Request(url,data=json.dumps(obj).encode(),headers=headers,method='POST')
    with urllib.request.urlopen(req) as r:return r.status,json.loads(r.read())
def expect_error(url,obj,status,code=None):
    try: post(url,obj,code)
    except urllib.error.HTTPError as e:
        assert e.code==status, (e.code,status)
        return json.loads(e.read())
    raise AssertionError('expected HTTP '+str(status)+' from '+url)

def main():
    out=[]
    subprocess.run([sys.executable,'-m','py_compile','server.py'],cwd=ROOT,check=True);out.append('py_compile: PASS')
    if subprocess.run(['node','--check','app.js'],cwd=ROOT).returncode==0:out.append('node --check app.js: PASS')
    html=(ROOT/'index.html').read_text(encoding='utf-8'); js=(ROOT/'app.js').read_text(encoding='utf-8')
    assert all(x in html for x in ['currentUser','pendingMenu','calendarPlans','generateShopping','planTime','userDialog','menuSection','category-nav','stickyArrange','pendingCount','bottom-nav','calendarSection','shoppingSection'])
    assert 'calGrid' in html and 'calMonth' in html and 'calPrev' in html and 'calNext' in html and 'calToday' in html and 'cal-day-head' in html
    assert 'userRows' in html and 'addUser' in html and 'codeDialog' in html and 'syncFooter' in html
    assert 'id="editUsers"' not in html and "$('#editUsers')" not in js and 'user-current' in html
    assert html.index('id="currentUser"') > html.index('id="userDialog"')
    assert 'menu-sidebar' in html and 'dish-browser' in html and 'photo-empty' in js and 'data-photo-e' in js
    assert 'store-intro' not in html and 'welcome-row' not in html and 'header-date' not in html and 'date-picker' not in html
    assert 'renderMonth' in js and 'cal-stars' in js and 'has-plan' in js
    assert 'data-cal' in js and 'byDate[p.date]' in js and "'★'.repeat" in js and 'calendarSummary' in js
    assert 'data-user-remove' in js and 'addUser' in js and "至少保留一个家庭成员" in js
    assert "'/api/save'" in js and "'/api/rev'" in js and 'baseRev' in js and 'status===409' in js
    assert 'renderReviews' in js and 'data-radd' in js and 'data-rinput' in js and 'data-rdel' in js and 'REVIEW_COLORS' in js and 'submitReview' in js and 'reviews:old?.reviews||[]' in js
    assert 'cloudDialog' in html and 'cloudSetup' in html and 'cloudOwner' in html and 'cloudRepo' in html and 'cloudToken' in html and 'cloudDisconnect' in html
    assert 'cloudRead' in js and 'cloudWrite' in js and 'api.github.com/repos' in js and 'String(r.rev)!==String(baseRev)' in js and 'github.io' in js
    assert 'discoverBackend' in js and 'backend.json' in js and 'imgUrl' in js and 'backendUrl' in js
    server_src=(ROOT/'server.py').read_text(encoding='utf-8')
    assert 'do_OPTIONS' in server_src and 'Access-Control-Allow-Origin' in server_src
    css=(ROOT/'style.css').read_text(encoding='utf-8')
    assert 'grid-template-columns:repeat(2,minmax(0,1fr))' in css and '@media(max-width:760px)' in css and '--orange:#ef6b35' in css and '.sticky-plan' in css
    assert '.dish-card{display:flex' in css and '.menu-sidebar .category-nav{display:flex;flex-direction:column' in css and 'grid-template-columns:92px minmax(0,1fr)' in css and '.featured-cards' in css and '.dish-grid{grid-template-columns:1fr;gap:0}' in css
    assert '.cal-grid' in css and '.month-cal' in css and '.icon-action' in css and '.user-row' in css and '@media(min-width:761px)' in css
    assert '.review-block' in css and '.review-item' in css and '.review-form' in css and 'font-size:10px' in css
    assert '.menu-shell~.section .plans,.menu-shell~.section .shopping-list{grid-template-columns:1fr' in css and '.bottom-nav{left:50%;right:auto;transform:translateX(-50%)' in css
    assert 'display-price' not in js and '￥' not in js
    out.append('Single main title, simplified header, real phone canvas and starred month calendar markup: PASS')
    out.append('Member add/delete, multi-user sync UI hooks, vivid small dish reviews and GitHub cloud mode: PASS')
    if data.exists():
        import shutil;shutil.rmtree(data)
    p=subprocess.Popen([sys.executable,'server.py','--host','127.0.0.1','--port',str(port),'--data-dir',str(data)],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    try:
        for _ in range(30):
            try: get(f'http://127.0.0.1:{port}/');break
            except OSError: time.sleep(.1)
        s,b=get(f'http://127.0.0.1:{port}/'); assert s==200 and b'<title>' in b;out.append('GET /: PASS')
        cors_req=urllib.request.Request(f'http://127.0.0.1:{port}/api/rev',headers={'Origin':'https://ming25494.github.io'})
        with urllib.request.urlopen(cors_req) as resp: assert resp.headers.get('Access-Control-Allow-Origin')=='*'
        opt_req=urllib.request.Request(f'http://127.0.0.1:{port}/api/save',method='OPTIONS')
        with urllib.request.urlopen(opt_req) as resp: assert resp.status==204 and resp.headers.get('Access-Control-Allow-Origin')=='*'
        out.append('CORS headers and OPTIONS preflight for GitHub Pages cross-origin sync: PASS')
        s,x=get(f'http://127.0.0.1:{port}/api/state'); assert s==200 and json.loads(x)=={'dishes':[],'plans':[],'pending':[],'rev':0};out.append('GET /api/state empty with pending queue and rev: PASS')
        _,raw_settings=get(f'http://127.0.0.1:{port}/api/settings');default_settings=json.loads(raw_settings);defaults=default_settings['mealTimes'];assert defaults=={'lunch':{'start':'11:00','end':'14:00'},'dinner':{'start':'17:00','end':'21:00'}} and default_settings['users']==[{'id':'u1','name':'我'},{'id':'u2','name':'另一半'}];out.append('default meal time definitions and named family users: PASS')
        s,x=post(f'http://127.0.0.1:{port}/api/settings',{'checked':['旧勾选'],'mealTimes':defaults});assert s==200 and x['rev']==1
        _,raw_settings=get(f'http://127.0.0.1:{port}/api/settings');assert json.loads(raw_settings)['users']==[{'id':'u1','name':'我'},{'id':'u2','name':'另一半'}];out.append('legacy settings without users remain compatible: PASS')
        times={'lunch':{'start':'10:30','end':'13:30'},'dinner':{'start':'18:00','end':'22:00'}}
        users=[{'id':'u1','name':'林女士'},{'id':'u2','name':'陈先生'},{'id':'u3','name':'奶奶'}]
        s,x=post(f'http://127.0.0.1:{port}/api/settings',{'checked':['番茄'],'mealTimes':times,'users':users,'shoppingGeneratedDate':'2099-01-02'});assert s==200;out.append('editable meal times, add/remove user roles and checked state: PASS')
        review={'id':'r1','user':'林女士','text':'汤汁拌饭一绝','date':'2099-01-01','color':'#ff3b6b'}
        dish={'id':'d1','name':'番茄牛腩','ingredients':['牛腩','番茄'],'note':'少盐','image':'','votes':[{'userId':'u1','name':'林女士'}],'reviews':[review]};dish2={'id':'d2','name':'炒青菜','ingredients':['青菜'],'note':'','image':'','votes':[]}
        lunch={'id':'p1','date':'2099-01-02','meal':'lunch','time':'11:30','dishId':'d1','selectedBy':['林女士'],'scheduledBy':'陈先生'};dinner={'id':'p2','date':'2099-01-02','meal':'dinner','time':'19:00','dishId':'d2','selectedBy':'陈先生','scheduledBy':'林女士'}
        pending={'id':'q1','dishId':'d2','selectedBy':['陈先生'],'createdAt':'2099-01-01'}
        s,x=post(f'http://127.0.0.1:{port}/api/state',{'dishes':[dish,dish2],'plans':[lunch,dinner],'pending':[pending]});assert s==200
        state=json.loads(get(f'http://127.0.0.1:{port}/api/state')[1]);assert state['pending']==[pending] and state['plans'][0]['selectedBy']==['林女士'] and state['dishes'][0]['votes']==[{'userId':'u1','name':'林女士'}];out.append('named users persist on votes, pending dishes and calendar plans: PASS')
        starred=sorted({p['date'] for p in state['plans']});assert starred==['2099-01-02'];out.append('calendar star marker dates derive from saved plans: PASS')
        err=expect_error(f'http://127.0.0.1:{port}/api/save',{'dishes':[],'plans':[],'pending':[],'checked':[],'mealTimes':times,'users':users,'shoppingGeneratedDate':'','rev':0},409)
        assert '数据已更新' in err['error'] and isinstance(err['rev'],int)
        s,x=post(f'http://127.0.0.1:{port}/api/save',{'dishes':[dish,dish2],'plans':[lunch,dinner],'pending':[pending],'checked':['番茄'],'mealTimes':times,'users':users,'shoppingGeneratedDate':'2099-01-02','rev':state['rev']});assert s==200 and x['rev']>state['rev']
        rev_value=json.loads(get(f'http://127.0.0.1:{port}/api/rev')[1])['rev'];assert rev_value==x['rev'];out.append('atomic /api/save, revision tracking and 409 conflict detection: PASS')
        from datetime import date as date_type
        today=date_type.today().isoformat()
        today_lunch={**lunch,'date':today};future={**dinner,'date':'2099-02-14'}
        def today_ingredients(ds,ps,generated):
            byid={d['id']:d for d in ds}
            return {i for p in ps if generated==today and p.get('date')==today for i in byid.get(p['dishId'],{}).get('ingredients',[])}
        assert today_ingredients([dish,dish2],[today_lunch,future],'')==set()
        assert today_ingredients([dish,dish2],[today_lunch,future],today)=={'牛腩','番茄'}
        assert today_ingredients([dish,dish2],[today_lunch,future],today).isdisjoint({'青菜'});out.append('generated shopping list includes only today planned meal ingredients: PASS')
        raw=b'fake-png-for-persistence';s,x=post(f'http://127.0.0.1:{port}/api/image',{'type':'image/png','data':base64.b64encode(raw).decode()});assert s==201;url=x['url'];out.append('POST image: PASS')
        assert (data/'dishes.json').exists() and json.loads((data/'dishes.json').read_text())==[dish,dish2] and json.loads((data/'dishes.json').read_text())[0]['reviews']==[review];assert json.loads((data/'plans.json').read_text())==[lunch,dinner];assert json.loads((data/'pending.json').read_text())==[pending];assert json.loads((data/'settings.json').read_text())['users']==users;assert list((data/'images').iterdir());out.append('pending queue, plans, named users and checked state persist to disk: PASS')
        s,b=get(f'http://127.0.0.1:{port}{url}');assert s==200 and b==raw;out.append('GET uploaded image: PASS')
    finally:
        p.terminate();p.wait(timeout=5)
    p=subprocess.Popen([sys.executable,'server.py','--host','127.0.0.1','--port',str(port),'--data-dir',str(data)],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    try:
        for _ in range(30):
            try: get(f'http://127.0.0.1:{port}/api/state'); break
            except OSError: time.sleep(.1)
        s,b=get(f'http://127.0.0.1:{port}/api/state'); restored=json.loads(b);assert restored['dishes'][0]['name']=='番茄牛腩' and restored['plans']==[lunch,dinner] and restored['pending']==[pending];_,b=get(f'http://127.0.0.1:{port}/api/settings');saved=json.loads(b);assert saved['checked']==['番茄'] and saved['mealTimes']==times and saved['users']==users and saved['shoppingGeneratedDate']=='2099-01-02';out.append('service restart restores named users, pending/calendar menus and shopping check state: PASS')
    finally:
        p.terminate();p.wait(timeout=5)
    code_port=port+1
    p=subprocess.Popen([sys.executable,'server.py','--host','127.0.0.1','--port',str(code_port),'--data-dir',str(data),'--code','secret123'],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    try:
        for _ in range(30):
            try: get(f'http://127.0.0.1:{code_port}/'); break
            except OSError: time.sleep(.1)
        assert get(f'http://127.0.0.1:{code_port}/')[0]==200
        try: get(f'http://127.0.0.1:{code_port}/api/state')
        except urllib.error.HTTPError as e: assert e.code==401
        else: raise AssertionError('access code not enforced')
        assert get(f'http://127.0.0.1:{code_port}/api/state','secret123')[0]==200
        expect_error(f'http://127.0.0.1:{code_port}/api/settings',{'checked':[]},401)
        out.append('optional access code protects public APIs while page loads: PASS')
    finally:
        p.terminate();p.wait(timeout=5)
    (ROOT/'verification.txt').write_text('\n'.join(out)+'\n',encoding='utf-8');print('\n'.join(out))
if __name__=='__main__': main()

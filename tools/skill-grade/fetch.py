import os,re,json,urllib.request
src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../core.js'),encoding='utf-8').read()
url=re.search(r"SUPABASE_URL\s*=\s*['\"]([^'\"]+)",src).group(1)
key=re.search(r"SUPABASE_ANON\s*=\s*['\"]([^'\"]+)",src).group(1)
def get(path):
    r=urllib.request.Request(url+'/rest/v1/'+path,headers={'apikey':key,'Authorization':'Bearer '+key})
    return json.load(urllib.request.urlopen(r))
rows=get('matches?status=eq.approved&select=match_date,sequence_no,created_at,a1_id,a1_name,a2_id,a2_name,b1_id,b1_name,b2_id,b2_name,score_a,score_b&order=match_date,sequence_no,created_at&limit=5000')
print(len(rows))
json.dump(rows,open('matches.json','w',encoding='utf-8'),ensure_ascii=False)
try:
    p=get('profiles?select=id,name&limit=5000'); print('profiles',len(p)); json.dump(p,open('profiles.json','w',encoding='utf-8'),ensure_ascii=False)
except Exception as e: print('profiles err',e)

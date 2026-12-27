#!/usr/bin/env python3
"""Bounded, one-at-a-time CD-i CUE/BIN to CHD preparation. No ROM writes."""
import fcntl, hashlib, json, os, pathlib, re, shutil, subprocess, sys, tempfile

MAX_MEMBER = 1024 * 1024 * 1024
RESERVE = 512 * 1024 * 1024

def digest(p):
    h=hashlib.sha256()
    with open(p,'rb') as f:
        for chunk in iter(lambda:f.read(1024*1024),b''): h.update(chunk)
    return h.hexdigest()

def safe_member(name):
    p=pathlib.PurePosixPath(name)
    return bool(name) and not p.is_absolute() and len(p.parts)==2 and all(x not in ('','.','..') for x in p.parts) and '\\' not in name

def cue_refs(data):
    text=data.decode('ascii')
    return re.findall(r'^FILE[ \t]+"([^"\r\n]+)"[ \t]+BINARY[ \t]*\r?$',text,re.I|re.M)

def source_stat(p, expected):
    st=p.lstat()
    if not p.is_file() or p.is_symlink() or st.st_size!=expected or st.st_nlink!=1: raise ValueError('source_identity')
    return {'dev':st.st_dev,'ino':st.st_ino,'size':st.st_size,'mtimeNs':str(st.st_mtime_ns),'ctimeNs':str(st.st_ctime_ns)}

def extract_member(archive, member, dest, expected):
    if not safe_member(member) or expected<1 or expected>MAX_MEMBER: raise ValueError('member_bounds')
    proc=subprocess.Popen(['timeout','240s','7z','x','-so','-bd','-mmt=1','-spd',str(archive),member],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
    count=0
    try:
        with open(dest,'xb') as out:
            while True:
                part=proc.stdout.read(1024*1024)
                if not part: break
                count+=len(part)
                if count>expected: raise ValueError('member_overflow')
                out.write(part)
        if proc.wait(timeout=10)!=0 or count!=expected: raise ValueError('member_extract')
    finally:
        if proc.poll() is None: proc.kill(); proc.wait()

def extract_solid_members(archive, members, temp):
    # One archive pass for solid files. Every requested path comes from the
    # pinned catalog; verify every output before chdman can read the CUE.
    for member, expected in members:
        if not safe_member(member) or expected < 1 or expected > MAX_MEMBER:
            raise ValueError('member_bounds')
    cmd=['7z','x','-y','-bd','-mmt=1','-spd','-o'+str(temp),str(archive),*[m for m,_ in members]]
    with open(temp/'extract.log','wb') as log:
        result=subprocess.run(cmd,stdout=log,stderr=subprocess.STDOUT,timeout=900)
    if result.returncode != 0: raise ValueError('member_extract')
    selected={m for m,_ in members}
    for entry in temp.rglob('*'):
        relative=entry.relative_to(temp).as_posix()
        if entry.is_symlink() or (entry.is_file() and relative not in selected and relative != 'extract.log'):
            raise ValueError('unexpected_archive_output')
    for member, expected in members:
        output=temp/member
        st=output.lstat()
        if not output.is_file() or output.is_symlink() or st.st_nlink != 1 or st.st_size != expected:
            raise ValueError('member_extract')

def prepare(source, roms_root, data_root, manifest):
    rows={r['source']:r for r in json.loads(pathlib.Path(manifest).read_text())['rows']}
    row=rows.get(source)
    if row is None: raise ValueError('unknown_catalog_source')
    cue=row['cue']; bins=row['bins']
    if not bins or not safe_member(cue) or any(not safe_member(b['path']) or
            pathlib.PurePosixPath(cue).parent!=pathlib.PurePosixPath(b['path']).parent for b in bins):
        raise ValueError('cue_member_contract')
    bin_names=[pathlib.PurePosixPath(b['path']).name for b in bins]
    if len(set(bin_names))!=len(bins): raise ValueError('duplicate_bin')
    if row['cueRefs'] and row['cueRefs']!=bin_names: raise ValueError('cue_member_contract')
    roms=pathlib.Path(roms_root).resolve(strict=True)
    archive=roms/source
    before=source_stat(archive,row['sourceBytes'])
    root=pathlib.Path(data_root).resolve(strict=True)/'ps5-prepared'/'cdi'
    root.mkdir(mode=0o700,parents=True,exist_ok=True)
    if root.is_symlink(): raise ValueError('cache_root_symlink')
    name=hashlib.sha256(source.encode()).hexdigest()[:24]
    target=root/(name+'.chd'); receipt=root/(name+'.json')
    lock=root/'.prepare.lock'
    with open(lock,'a+b') as lf:
        fcntl.flock(lf,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if target.exists() or receipt.exists(): raise ValueError('cache_target_exists_review')
        need=sum(m['bytes'] for m in bins)+row['cueBytes']
        if need>MAX_MEMBER or shutil.disk_usage(root).free<2*need+RESERVE: raise ValueError('free_space')
        try:
            full=float(pathlib.Path('/proc/pressure/io').read_text().splitlines()[1].split('avg10=')[1].split()[0])
            if full>=10: raise ValueError('io_pressure')
        except FileNotFoundError: pass
        source_sha=digest(archive)
        if source_stat(archive,row['sourceBytes'])!=before: raise ValueError('source_changed')
        with tempfile.TemporaryDirectory(prefix='.cdi-work-',dir=root) as temp:
            tmp=pathlib.Path(temp); cue_file=tmp/pathlib.PurePosixPath(cue).name
            if row['solid']:
                extract_solid_members(archive,[(b['path'],b['bytes']) for b in bins]+[(cue,row['cueBytes'])],tmp)
                for b in bins: os.rename(tmp/b['path'],tmp/pathlib.PurePosixPath(b['path']).name)
                os.rename(tmp/cue,cue_file)
            else:
                if len(bins)!=1: raise ValueError('nonsolid_shape')
                extract_member(archive,bins[0]['path'],tmp/bin_names[0],bins[0]['bytes'])
                extract_member(archive,cue,cue_file,row['cueBytes'])
            cue_sha=digest(cue_file)
            if (row['cueSha256'] and cue_sha!=row['cueSha256']) or cue_refs(cue_file.read_bytes())!=bin_names:
                raise ValueError('cue_mismatch')
            for b,name in zip(bins,bin_names):
                if (tmp/name).stat().st_size != b['bytes']: raise ValueError('bin_size')
            image=tmp/'candidate.chd'
            for cmd,seconds in [(['chdman','createcd','-i',str(cue_file),'-o',str(image)],600),(['chdman','verify','-i',str(image)],300)]:
                with open(tmp/'chdman.log','wb') as log:
                    p=subprocess.run(cmd,stdout=log,stderr=subprocess.STDOUT,timeout=seconds)
                if p.returncode!=0: raise ValueError('chdman_failed')
            if image.stat().st_size<16 or image.open('rb').read(8)!=b'MComprHD': raise ValueError('chd_header')
            chd_sha=digest(image); chd_bytes=image.stat().st_size
            if digest(archive)!=source_sha or source_stat(archive,row['sourceBytes'])!=before: raise ValueError('source_changed')
            os.chmod(image,0o400)
            os.rename(image,target)
            record={'version':1,'source':source,'sourceSha256':source_sha,'sourceStat':before,'cueSha256':cue_sha,'binSha256':[digest(tmp/name) for name in bin_names],'chdSha256':chd_sha,'chdBytes':chd_bytes,'chdStat':source_stat(target,chd_bytes)}
            temp_receipt=tmp/'receipt.json'; temp_receipt.write_text(json.dumps(record,separators=(',',':'))+'\n'); os.rename(temp_receipt,receipt)
            return record

if __name__=='__main__':
    try:
        result=prepare(*sys.argv[1:5]); print(json.dumps({'status':'READY','chdBytes':result['chdBytes']}))
    except Exception as e:
        print(json.dumps({'status':'FAILED','reason':str(e)}),file=sys.stderr); sys.exit(1)

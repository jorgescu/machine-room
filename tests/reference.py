"""A separate byte interpreter. No imports from the simulator or generated decoder."""
import argparse
import hashlib
import json
from pathlib import Path
import random
import subprocess


def reference(words):
    pc, retired = 0, 0
    regs, data = [0]*4, [0]*64
    flags = dict.fromkeys("ZNCV", False)
    def snap(status="ready", fault=None):
        return [pc, regs[:], data[:], flags.copy(), retired, status, fault]
    history = [snap()]
    while True:
        fault = None
        if retired == 80:
            fault = "FUEL"
        elif not 0 <= pc < len(words):
            fault = "FETCH"
        else:
            word = words[pc]
            high, operand = divmod(word, 256)
            opcode, modifiers = divmod(high, 16)
            dest, mode = divmod(modifiers, 4)
            following = pc + 1
            if opcode == 1:
                if mode: fault = "ENCODING"
                else: regs[dest] = operand
            elif opcode in (2,3):
                if mode not in (0,2) or (mode == 2 and operand >= 4):
                    fault = "ENCODING"
                else:
                    addr = regs[operand] if mode else operand
                    if addr >= 64: fault = "ADDRESS"
                    elif opcode == 2: regs[dest] = data[addr]
                    else: data[addr] = regs[dest]
            elif opcode in (4,5,6):
                if operand: fault = "ENCODING"
                else:
                    a, b = regs[dest], regs[mode]
                    sign = 1 if opcode == 4 else -1
                    result = a + sign*b
                    signed = lambda n: int.from_bytes(bytes([n]), "big", signed=True)
                    v = signed(a) + sign*signed(b)
                    flags = dict(Z=result%256==0,N=result%256>=128,C=result>=256 if sign==1 else result>=0,V=not -128<=v<=127)
                    if opcode != 6: regs[dest] = result%256
            elif opcode in (7,8):
                if modifiers: fault = "ENCODING"
                elif opcode==7 or flags["Z"]:
                    following += int.from_bytes(bytes([operand]), "big", signed=True)
                    if not 0<=following<len(words): fault = "BRANCH"
            elif word == 0xf000:
                retired += 1
                history.append(snap("halted"))
                return history
            else:
                fault = "ENCODING" if opcode==15 else "OPCODE"
            if not fault:
                pc=following
                retired+=1
                history.append(snap())
        if fault:
            history.append(snap("fault",fault))
            return history


def main():
    arg=argparse.ArgumentParser()
    arg.add_argument("--out",type=Path)
    opt=arg.parse_args()
    gold=json.loads(Path("fixtures/golden.json").read_text())
    programs=[[int(w,16) for w in g["words"]] for g in gold.values()]
    rng=random.Random(1313)
    for i in range(256):
        length=rng.randrange(5,20)
        code=[]
        for j in range(length):
            op=rng.randrange(1,9);r=rng.randrange(4);s=rng.randrange(4)
            if op==1: word=4096+1024*r+rng.randrange(256)
            elif op in (2,3):word=op*4096+r*1024+(rng.randrange(72) if rng.random()<.7 else 512+s)
            elif op in (4,5,6):word=op*4096+r*1024+s*256
            else:word=op*4096+(rng.randrange(length+1)-j-1)%256
            code.append(word)
        programs.append(code+[0xf000])
    programs.extend([[0xf001],[0],[0x1100],[0x22ff],[0x707f],[0x2040],[0x1000],[0x70ff],[]])
    expected=[reference(p) for p in programs]
    ans=subprocess.run(["node","tests/batch.mjs"],input=json.dumps(programs),text=True,capture_output=True,check=True)
    actual=json.loads(ans.stdout)
    assert len(actual)==len(expected)
    for idx,(left,right) in enumerate(zip(expected,actual,strict=True)):
        assert left==right, f"Architectural trace disagreement in program {idx}"
    evidence={"workload_sha256":hashlib.sha256(json.dumps(programs,separators=(",",":")).encode()).hexdigest(),"seed":1313,"goldens":len(gold),"generated":256,"boundary_programs":9,"programs":len(programs),"frames":sum(map(len,expected)),"outcomes":{},"architectural_sha256":hashlib.sha256(json.dumps(expected,sort_keys=True,separators=(",",":")).encode()).hexdigest()}
    for tr in expected:
        reason=tr[-1][-1] or tr[-1][-2]
        evidence["outcomes"][reason]=evidence["outcomes"].get(reason,0)+1
    if opt.out:opt.out.write_text(json.dumps(evidence,indent=2)+"\n")
    print(json.dumps(evidence))


if __name__=="__main__":
    main()

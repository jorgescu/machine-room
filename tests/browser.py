"""Browser acceptance for the stand-alone build. Optional QA dependency: Playwright."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
from datetime import datetime, timezone

from playwright.sync_api import expect, sync_playwright

PROJECT = Path(__file__).resolve().parents[1]
def inspect(page, url, evidence, screenshot=False):
    evidence.mkdir(parents=True, exist_ok=True)
    errors, requests = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: requests.append(r.url))
    page.set_viewport_size({"width":1440,"height":1080})
    page.goto(url)
    expect(page.locator("#opTitle")).to_have_text("ADD R0, R1")
    page.locator("#spatial summary").click()
    expect(page.locator("#map text[data-active=true]").filter(has_text="ALU")).to_be_visible()
    with page.expect_download() as download:
        page.locator("#exportFrames").click()
    record = json.loads(download.value.path().read_bytes())
    assert record["frames"][record["index"]]["event"]["op"] == "ADD"
    page.locator("#spatial summary").click()
    compared = 0
    fixtures = json.loads((PROJECT/"fixtures/golden.json").read_bytes())
    for name in fixtures:
        page.locator("#preset").select_option(name)
        for t in architectural_trace(name):
            state = t["state"]
            expect(page.locator("#pcChip")).to_have_text(f"PC 0x{state['pc']:02X}")
            values = page.locator("#regs b").all_text_contents()
            assert [int(x,16) for x in values] == state["registers"]
            flags = page.locator("#flags span").all_text_contents()
            assert flags==[k+" "+str(int(state["flags"][k])) for k in ("Z","N","C","V")]
            data = page.locator("#memory .cell").evaluate_all("(cells) => cells.map(c => [Number(c.dataset.address),parseInt(c.querySelector('b').textContent,16)])")
            assert len(data)==16 and all(state["ram"][addr]==value for addr,value in data)
            if t["event"]:
                expect(page.locator("#reason")).to_have_text(t["event"]["description"])
            compared+=1
            if state["status"]=="ready": page.locator("#step").click()
        for addr in [0,16,32,48]:
            page.locator("#memPage").select_option(str(addr))
            assert [int(s,16) for s in page.locator("#memory .cell b").all_text_contents()]==state["ram"][addr:addr+16]
        if name=="triangle":
            page.locator("#memPage").select_option("16")
            expect(page.locator("[data-address='16'] b")).to_have_text("06")
            if screenshot: page.screenshot(path=str(evidence/"countdown-halted.png"),full_page=True)
            page.locator("#back").click(); page.locator("#back").click()
            expect(page.locator("[data-address='16'] b")).to_have_text("00")
            page.locator("#cursor").press("End");expect(page.locator("#status")).to_have_text("HALTED")
    page.locator('[data-tab="cache"]').click()
    expect(page.locator("#cacheTotals")).to_have_text("4 hits · 4 misses")
    page.locator("#block").press("ArrowRight");page.locator("#block").press("ArrowRight")
    expect(page.locator("#cacheTotals")).to_have_text("7 hits · 1 miss")
    page.locator("#accesses").select_option("cpu")
    expect(page.locator("#cacheTotals")).to_have_text("7 hits · 1 miss")
    page.locator("#cacheCursor").press("Home");expect(page.locator("#cacheTitle")).to_have_text("Empty cache")
    page.locator("#cacheTitle").click()
    position=page.locator("#cachePos").text_content()
    page.keyboard.press("ArrowRight")
    assert page.locator("#cachePos").text_content()!=position
    page.keyboard.press("ArrowLeft")
    assert page.locator("#cachePos").text_content()==position
    page.locator("#assoc").select_option("2")
    page.locator("#policy").select_option("fifo")
    expect(page.locator("#cacheKicker")).to_have_text("2-WAY SET-ASSOCIATIVE CACHE")
    page.locator("#assocB").select_option("4")
    expect(page.locator("#cacheCompare")).to_contain_text("4-way")
    # Both configurations must remain valid when the shared line count drops.
    page.locator("#nLines").select_option("1")
    for selector in ("#assoc", "#assocB"):
        expect(page.locator(selector)).to_have_value("1")
        expect(page.locator(selector + " option:disabled")).to_have_count(2)
    expect(page.locator("#cacheWays .way")).to_have_count(1)
    page.locator("#nLines").select_option("2")
    page.locator("#accesses").select_option("cycle")
    page.locator("#block").press("Home")
    for selector in ("#assoc", "#assocB"):
        page.locator(selector).select_option("2")
    page.locator("#policy").select_option("lru")
    page.locator("#policyB").select_option("fifo")
    expect(page.locator("#cacheCompare")).to_contain_text("LRU — 2/5 hits")
    expect(page.locator("#cacheCompare")).to_contain_text("FIFO — 1/5 hits")
    expect(page.locator("#cacheCompare")).to_contain_text("First divergence at access 5")
    page.locator('[data-tab="threads"]').click()
    results={}
    for mode,counter,title in [("race",1,"Schedule complete"),("mutex",2,"Schedule complete"),("deadlock",0,"Deadlock detected")]:
        page.locator("#threadMode").select_option(mode);page.locator("#witness").click()
        expect(page.locator("#threadTitle")).to_have_text(title)
        expect(page.locator("#threadGrid b").last).to_have_text(str(counter))
        if mode=="deadlock":
            expect(page.locator("#waitGraph svg")).to_have_attribute("aria-label","Wait-for graph. A waits for B. B waits for A")
        results[mode]=[counter,title]
    page.locator("#threadReset").click();page.locator("#schedA").click();expect(page.locator("#threadReason")).to_contain_text("acquired X")
    page.locator('[data-tab="cpu"]').click();page.locator("#edit").click()
    page.locator("#sourceInput").fill("NOT_AN_OPCODE");page.locator("#assemble").click()
    expect(page.locator("#editorMsg")).to_contain_text("Unknown instruction")
    sample="MOV R0, 7\nSTORE [31], R0\nHALT"
    page.locator("#sourceInput").fill(sample);page.locator("#assemble").click();page.locator("#finish").click()
    expect(page.locator("[data-address='31'] b")).to_have_text("07")
    page.locator("#share").click()
    if url.startswith("http"):
        share=page.locator("#shareUrl").input_value()
        assert share.startswith(url.rstrip("/")+"/#program=")
        page.goto(share);expect(page.locator("#preset")).to_have_value("custom")
        page.locator("#finish").click();expect(page.locator("[data-address='31'] b")).to_have_text("07")
    else:expect(page.locator("#editorMsg")).to_contain_text("hosted workbench")
    page.locator("#preset").select_option("triangle");page.locator("#preset").select_option("custom")
    page.locator("#finish").click();expect(page.locator("[data-address='31'] b")).to_have_text("07")
    page.locator("#guideBtn").click()
    with page.expect_download() as dl:page.locator("#downloadSource").click()
    downloaded=Path(dl.value.path()).read_text()
    for path in (PROJECT/"packages/machine-core").glob("*.ts"):assert path.read_text() in downloaded
    page.locator("#closeGuide").click()
    page.locator("#preset").select_option("triangle");page.locator("#play").click()
    expect(page.locator("#position")).not_to_have_text("Step 0 / 20")
    page.locator("#play").click();expect(page.locator("#play")).to_have_text("Play")
    for width in (320, 360, 390):
        page.set_viewport_size({"width": width, "height": 844})
        for tab in ("cpu", "cache", "threads"):
            page.locator('[data-tab="' + tab + '"]').click()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    if url.startswith("file:"):assert not any(v.startswith(("http:","https:")) for v in requests)
    assert not errors,errors
    result={"timestamp":datetime.now(timezone.utc).isoformat(),"fixture_frames":compared,"fixtures":len(fixtures),"all_final_memory_bytes_per_fixture":64,"rewind_before_store":True,"cache_hits_one_byte":4,"cache_hits_four_bytes":7,"cache_keyboard_stepping":True,"cache_assoc_policy_controls":True,"cache_comparison_panel":True,"thread_examples":results,"edited_program_ram31":7,"source_download_checked":True,"mobile_width":390,"mobile_widths":[320,360,390],"line_count_regression":True,"javascript_errors":0,"share_fragment_roundtrip":url.startswith("http"),"offline_no_http_requests":url.startswith("file:")}
    return result


def architectural_trace(name):
    with tempfile.TemporaryDirectory() as d:
        path=Path(d)/"trace.json"
        subprocess.run(["node","scripts/cli.mjs","run","fixtures/"+name+".asm",str(path)],check=True,capture_output=True,cwd=PROJECT)
        return json.loads(path.read_bytes())["frames"]


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--url",default=(PROJECT/"dist/index.html").as_uri())
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--chromium")
    args=parser.parse_args()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=args.chromium)
        page=browser.new_page()
        data=inspect(page,args.url,args.out,True)
        path=args.out/"countdown-halted.png";data["screenshot_sha256"]=hashlib.sha256(path.read_bytes()).hexdigest()
        (args.out/"browser.json").write_text(json.dumps(data,indent=2)+"\n")
        print(json.dumps(data));browser.close()


if __name__=="__main__":
    main()

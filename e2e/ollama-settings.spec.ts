import {expect,test} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";

// Real canonical Settings UI, actual authenticated PUT/GET and persisted
// ai.chat row in a disposable harness. No provider test or inference.
test("Ollama settings distinguish empty suggestions from explicit saved local values",async({page},info)=>{
  test.setTimeout(180000);
  const email="ollama-settings-"+randomUUID()+"@ibismuh.test";
  const result=await page.request.post("/api/auth/register",{data:{name:"Local settings fixture",email,password:randomUUID()+"Aa1!"}});
  expect(result.status()).toBe(201);
  const registration=await result.json();if(registration.verification?.url)await page.request.get(registration.verification.url);
  // Same isolated harness database as the app, never a production account.
  const env=await readFile(".env","utf8").catch(()=>"");
  for(const line of env.split(/\r?\n/)){const m=line.match(/^([A-Z0-9_]+)=(.*)$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2].replace(/^"|"$/g,"");}
  expect(process.env.DATABASE_URL??"").toMatch(/^file:/);
  const {db}=await import("../src/lib/db");
  const actor=await db.user.findUniqueOrThrow({where:{email},select:{id:true}});
  const stored=async()=>{
    const row=await db.userSetting.findUniqueOrThrow({where:{userId_key:{userId:actor.id,key:"ai.chat"}},select:{value:true}});
    return JSON.parse(row.value) as {provider:string;model:string;baseUrl?:string};
  };
  const settings="/api/settings/ai";
  const read=async()=>{const r=await page.request.get(settings);expect(r.ok()).toBe(true);return (await r.json()).capabilities;};
  let tests=0,external=0;
  await page.route("**/*",route=>{
    const u=new URL(route.request().url());
    if(u.pathname===settings&&route.request().method()==="POST"){tests++;return route.abort();}
    if(["http:","https:"].includes(u.protocol)&&!["localhost","127.0.0.1","::1"].includes(u.hostname)){external++;return route.abort();}
    return route.continue();
  });
  await page.route("**/api/music**",route=>route.fulfill({json:{tracks:[],settings:null,needsSeed:false}}));
  try{
    // Synthetic key only: exercise saved Groq metadata, never read or send
    // any real provider credentials. The test never invokes an adapter.
    const cloud=await page.request.put(settings,{data:{scope:"capability",capability:"chat",provider:"groq",model:"openai/gpt-oss-20b",baseUrl:"https://api.groq.com/openai/v1",apiKey:"fixture-"+randomUUID()}});
    expect(cloud.status()).toBe(200);
    const voice=await page.request.put(settings,{data:{scope:"capability",capability:"tts",provider:"kokoro",model:"kokoro",baseUrl:"http://127.0.0.1:18765/v1"}});
    expect(voice.status()).toBe(200);
    const prior=await read();
    expect(prior.chat.keys.groq.hasKey).toBe(true);
    expect(prior.tts.provider).toBe("kokoro");
    expect(prior.asr.provider).toBe("kokoro");
    const noAsr=()=>db.userSetting.count({where:{userId:actor.id,key:"ai.asr"}});
    expect(await noAsr()).toBe(0);
    // Intentionally leave the separate ASR capability unselected; the
    // existing read path may expose the legacy inherited TTS preference.
    await page.goto("/#/settings");
    const row=page.getByRole("group",{name:"Script writing provider settings"});
    await expect(row.getByLabel("Model",{exact:true})).toHaveValue("openai/gpt-oss-20b");
    await expect(page.getByRole("group",{name:"Transcription provider settings"}).getByText("The displayed voiceover-derived or historical preference is not a supported transcription provider.",{exact:false})).toBeVisible();
    const choose=row.getByRole("button",{name:"Use Ollama (local) for Script writing",exact:true});
    await choose.click();
    const model=row.getByLabel("Model",{exact:true}),url=row.getByLabel("API base URL",{exact:true});
    await expect(model).toHaveValue("");await expect(url).toHaveValue("");
    await expect(model).toHaveAttribute("placeholder","Not entered — exact installed tag");
    await expect(url).toHaveAttribute("placeholder","Not entered — type loopback URL");
    await expect(row.getByText("Incomplete form: model not entered · API URL not entered.")).toBeVisible();
    await expect(row.getByText("Catalog examples only", {exact:false})).toBeVisible();
    expect((await stored()).provider).toBe("groq");

    const save=async(all=false)=>{
      const pending=page.waitForResponse(r=>r.url().endsWith(settings)&&r.request().method()==="PUT"&&r.request().postDataJSON()?.capability==="chat");
      await page.getByRole("button",{name:all?"Save All Changes":"Save & apply",exact:true}).click();
      const sent=await pending;expect(sent.status()).toBe(200);
      // Await the whole save flow (not just the first per-capability PUT).
      await expect(page.getByText(all?"All settings saved":"AI providers updated",{exact:true})).toBeVisible();
      expect(await noAsr()).toBe(0); // inherited unsupported state is not saved
      await expect(page.getByText("Could not save AI settings",{exact:true})).toHaveCount(0);
    };
    // Choosing Ollama alone never saves a hidden catalog default.
    await save();
    const empty=await stored();expect(empty).toMatchObject({provider:"ollama",model:""});expect(empty.baseUrl??"").toBe("");
    await page.reload();
    await expect(model).toHaveValue("");await expect(url).toHaveValue("");
    await expect(row.getByText("Incomplete form: model not entered · API URL not entered.")).toBeVisible();

    await row.getByRole("button",{name:"Use suggested loopback URL",exact:true}).click();
    await expect(url).toHaveValue("http://127.0.0.1:11434/v1");
    await expect(model).toHaveValue("");
    await expect(row.getByText("Incomplete form: model not entered · API URL entered.")).toBeVisible();
    expect((await stored()).baseUrl??"").toBe("");
    await model.fill("qwen2.5:7b");
    await expect(row.getByText("Both values entered. Not a connection or model-readiness check.")).toBeVisible();
    await choose.click(); // reopening the same provider must not erase fields
    await expect(model).toHaveValue("qwen2.5:7b");
    await expect(url).toHaveValue("http://127.0.0.1:11434/v1");
    await save();
    expect(await stored()).toMatchObject({provider:"ollama",model:"qwen2.5:7b",baseUrl:"http://127.0.0.1:11434/v1"});
    await page.reload();await expect(model).toHaveValue("qwen2.5:7b");await expect(url).toHaveValue("http://127.0.0.1:11434/v1");

    // No hard-coded user-device port. An explicit different operator port
    // persists exactly, and the suggested URL cannot replace that value.
    await url.fill("http://127.0.0.1:11435/v1");
    await expect(row.getByRole("button",{name:"Use suggested loopback URL",exact:true})).toHaveCount(0);
    await save(true);
    await page.reload();await expect(model).toHaveValue("qwen2.5:7b");await expect(url).toHaveValue("http://127.0.0.1:11435/v1");
    const final=await read();
    expect(final.chat).toMatchObject({provider:"ollama",model:"qwen2.5:7b",baseUrl:"http://127.0.0.1:11435/v1",hasKey:false});
    expect(final.chat.keys.groq).toEqual(prior.chat.keys.groq);
    expect(final.tts).toEqual(prior.tts);
    expect(await stored()).toMatchObject({provider:"ollama",model:"qwen2.5:7b",baseUrl:"http://127.0.0.1:11435/v1"});
    expect(final.asr.provider).toBe("kokoro");expect(await noAsr()).toBe(0);
    // An explicit compatible transcription selection still saves normally;
    // the unrelated inherited skip is not a provider/dispatch bypass.
    const asr=page.getByRole("group",{name:"Transcription provider settings"});
    await asr.getByRole("combobox").click();
    await page.getByRole("option",{name:"Groq Whisper (quota unverified)",exact:true}).click({timeout:15000});
    await asr.getByLabel("Model",{exact:true}).fill("whisper-large-v3-turbo");
    const asrPut=page.waitForResponse(r=>r.url().endsWith(settings)&&r.request().method()==="PUT"&&r.request().postDataJSON()?.capability==="asr");
    await page.getByRole("button",{name:"Save & apply",exact:true}).click();
    expect((await asrPut).status()).toBe(200);
    await expect(page.getByText("AI providers updated",{exact:true})).toBeVisible();
    expect((await read()).asr).toMatchObject({provider:"groq",model:"whisper-large-v3-turbo"});
    expect(await noAsr()).toBe(1);
    expect(tests).toBe(0);expect(external).toBe(0);
    const guidance=row.getByLabel("Ollama configuration guidance");
    for(const width of [1440,390,320]){
      await page.setViewportSize({width,height:844});await guidance.scrollIntoViewIfNeeded();
      expect(await guidance.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
      await page.screenshot({path:info.outputPath(`ollama-settings-${width}.png`)});
    }
  }finally{
    await page.request.post("/api/account/delete",{data:{confirm:"DELETE"}});
  }
});

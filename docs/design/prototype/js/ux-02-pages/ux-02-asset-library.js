/* Page-specific behavior for ux-02-asset-library */
// === Mock asset data ===
    const ASSETS = [
      { id:'a01', name:'Solar Panel Array', cat:'illustrations', type:'Illustration', format:'SVG', dims:'1920 × 1080', duration:null, usage:4, provenance:'AI-generated · Scene 2', provenanceType:'ai', tags:['solar','panel','scene-2','whiteboard'], colors:['#7568F5','#F0B45B'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><circle cx="160" cy="40" r="22" fill="#F0B45B" opacity="0.9"/><g stroke="#7568F5" stroke-width="3" fill="none" stroke-linecap="round"><rect x="40" y="80" width="120" height="80" rx="4"/><line x1="40" y1="106" x2="160" y2="106"/><line x1="40" y1="134" x2="160" y2="134"/><line x1="73" y1="80" x2="73" y2="160"/><line x1="106" y1="80" x2="106" y2="160"/></g>` },
      { id:'a02', name:'Charge Controller Box', cat:'illustrations', type:'Illustration', format:'SVG', dims:'1920 × 1080', duration:null, usage:3, provenance:'AI-generated · Scene 3', provenanceType:'ai', tags:['controller','scene-3','electronics'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="60" y="60" width="80" height="80" rx="6" fill="#151821" stroke="#36C99A" stroke-width="3"/><rect x="75" y="75" width="50" height="6" fill="#36C99A"/><rect x="75" y="90" width="30" height="4" fill="#969CAB"/><circle cx="120" cy="125" r="6" fill="#F0B45B"/>` },
      { id:'a03', name:'Battery Stack', cat:'illustrations', type:'Illustration', format:'SVG', dims:'1920 × 1080', duration:null, usage:2, provenance:'AI-generated · Scene 4', provenanceType:'ai', tags:['battery','scene-4','storage'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><g stroke="#F0B45B" stroke-width="3" fill="none"><rect x="50" y="60" width="30" height="80" rx="3"/><rect x="85" y="60" width="30" height="80" rx="3"/><rect x="120" y="60" width="30" height="80" rx="3"/></g><g stroke="#36C99A" stroke-width="2" fill="none"><path d="M50 100 L 150 100" stroke-dasharray="4 4"/></g>` },
      { id:'a04', name:'Power Inverter', cat:'illustrations', type:'Illustration', format:'SVG', dims:'1920 × 1080', duration:null, usage:2, provenance:'AI-generated · Scene 5', provenanceType:'ai', tags:['inverter','scene-5','power'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="55" y="65" width="90" height="70" rx="4" fill="#151821" stroke="#7568F5" stroke-width="3"/><path d="M75 100 q 12 -15 25 0 q 12 15 25 0" stroke="#7568F5" stroke-width="2.5" fill="none"/><rect x="75" y="120" width="50" height="4" fill="#F0B45B"/>` },
      { id:'a05', name:'Sun Icon', cat:'illustrations', type:'Illustration', format:'SVG', dims:'512 × 512', duration:null, usage:6, provenance:'Drawn by Ismail · Scene 1', provenanceType:'manual', tags:['sun','scene-1','weather','reusable'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><circle cx="100" cy="100" r="32" fill="#F0B45B"/><g stroke="#F0B45B" stroke-width="3.5" stroke-linecap="round"><line x1="100" y1="40" x2="100" y2="56"/><line x1="100" y1="144" x2="100" y2="160"/><line x1="40" y1="100" x2="56" y2="100"/><line x1="144" y1="100" x2="160" y2="100"/><line x1="58" y1="58" x2="68" y2="68"/><line x1="132" y1="132" x2="142" y2="142"/><line x1="58" y1="142" x2="68" y2="132"/><line x1="132" y1="68" x2="142" y2="58"/></g>` },
      { id:'a06', name:'Household Load Icon', cat:'illustrations', type:'Illustration', format:'SVG', dims:'512 × 512', duration:null, usage:1, provenance:'AI-generated · Scene 5', provenanceType:'ai', tags:['house','scene-5','load'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><path d="M55 110 L 100 65 L 145 110 L 145 155 L 55 155 Z" fill="#151821" stroke="#36C99A" stroke-width="3"/><rect x="85" y="120" width="30" height="35" fill="#0B0D12" stroke="#36C99A" stroke-width="2"/><rect x="70" y="100" width="10" height="10" fill="#F0B45B"/>` },
      { id:'a07', name:'Energy Flow Arrow', cat:'illustrations', type:'Illustration', format:'SVG', dims:'1920 × 1080', duration:null, usage:8, provenance:'Drawn by Ismail · Reusable', provenanceType:'manual', tags:['arrow','flow','energy','reusable'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><path d="M30 100 Q 80 100 100 80 Q 120 60 150 60" stroke="#36C99A" stroke-width="3" fill="none" stroke-linecap="round"/><polygon points="150,50 168,60 150,70" fill="#36C99A"/><circle cx="30" cy="100" r="4" fill="#7568F5"/>` },
      { id:'a08', name:'Wiring Diagram Lines', cat:'illustrations', type:'Illustration', format:'SVG', dims:'1920 × 1080', duration:null, usage:5, provenance:'Drawn by Ismail · Scene 2', provenanceType:'manual', tags:['wiring','lines','scene-2'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><g stroke="#969CAB" stroke-width="2" fill="none" stroke-dasharray="6 6"><path d="M20 60 L 180 60"/><path d="M20 100 L 180 100"/><path d="M20 140 L 180 140"/></g><g stroke="#7568F5" stroke-width="3" fill="none"><path d="M60 60 L 60 140"/><path d="M120 60 L 120 140"/></g>` },
      { id:'a09', name:'Opening Hook Frame', cat:'illustrations', type:'Illustration', format:'SVG', dims:'1920 × 1080', duration:null, usage:1, provenance:'AI-generated · Scene 1', provenanceType:'ai', tags:['hook','scene-1','title'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="20" y="20" width="160" height="160" rx="6" fill="#151821" stroke="#292D37"/><text x="40" y="80" fill="#F4F5F8" font-family="Inter" font-weight="700" font-size="14">HOW SOLAR</text><text x="40" y="100" fill="#7568F5" font-family="Inter" font-weight="700" font-size="14">POWER WORKS</text><rect x="40" y="115" width="60" height="3" fill="#F0B45B"/><circle cx="150" cy="50" r="12" fill="#F0B45B"/>` },
      { id:'a10', name:'Conclusion Frame', cat:'illustrations', type:'Illustration', format:'SVG', dims:'1920 × 1080', duration:null, usage:0, provenance:'AI-generated · Scene 6', provenanceType:'ai', tags:['conclusion','scene-6','summary'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="20" y="20" width="160" height="160" rx="6" fill="#151821" stroke="#292D37"/><g stroke="#36C99A" stroke-width="2" fill="none"><circle cx="100" cy="80" r="20"/><path d="M92 80 l 6 6 l 12 -12"/></g><text x="55" y="135" fill="#969CAB" font-family="Inter" font-size="10">Solar Power System</text>` },
      { id:'a11', name:'Cloud Sketch', cat:'illustrations', type:'Illustration', format:'PNG', dims:'1024 × 768', duration:null, usage:0, provenance:'AI-generated · Scene 1', provenanceType:'ai', tags:['cloud','scene-1','weather'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><path d="M60 120 q -20 0 -20 -20 q 0 -20 20 -20 q 5 -25 35 -25 q 25 0 30 20 q 20 0 20 20 q 0 25 -25 25 Z" fill="#151821" stroke="#969CAB" stroke-width="2.5"/>` },
      { id:'a12', name:'Sun Rays Decoration', cat:'illustrations', type:'SVG', format:'SVG', dims:'512 × 512', duration:null, usage:2, provenance:'Drawn by Ismail · Reusable', provenanceType:'manual', tags:['sun','rays','decoration','reusable'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><g stroke="#F0B45B" stroke-width="2" stroke-linecap="round" opacity="0.8"><line x1="100" y1="20" x2="100" y2="50"/><line x1="100" y1="150" x2="100" y2="180"/><line x1="20" y1="100" x2="50" y2="100"/><line x1="150" y1="100" x2="180" y2="100"/><line x1="44" y1="44" x2="64" y2="64"/><line x1="136" y1="136" x2="156" y2="156"/><line x1="44" y1="156" x2="64" y2="136"/><line x1="136" y1="64" x2="156" y2="44"/></g><circle cx="100" cy="100" r="22" fill="#F0B45B"/>` },
      { id:'a13', name:'DC Current Symbol', cat:'illustrations', type:'Illustration', format:'SVG', dims:'256 × 256', duration:null, usage:3, provenance:'Drawn by Ismail · Reusable', provenanceType:'manual', tags:['dc','symbol','electric','reusable'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><line x1="40" y1="100" x2="80" y2="100" stroke="#7568F5" stroke-width="3"/><line x1="80" y1="60" x2="80" y2="140" stroke="#7568F5" stroke-width="3"/><line x1="100" y1="60" x2="100" y2="140" stroke="#36C99A" stroke-width="3" stroke-dasharray="6 4"/><line x1="100" y1="60" x2="100" y2="140" stroke="#36C99A" stroke-width="3"/><line x1="120" y1="100" x2="160" y2="100" stroke="#7568F5" stroke-width="3"/>` },
      { id:'a14', name:'AC Current Symbol', cat:'illustrations', type:'Illustration', format:'SVG', dims:'256 × 256', duration:null, usage:2, provenance:'Drawn by Ismail · Reusable', provenanceType:'manual', tags:['ac','symbol','electric','reusable'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><line x1="40" y1="100" x2="80" y2="100" stroke="#7568F5" stroke-width="3"/><path d="M80 100 q 10 -20 20 0 q 10 20 20 0" stroke="#36C99A" stroke-width="3" fill="none"/><line x1="120" y1="100" x2="160" y2="100" stroke="#7568F5" stroke-width="3"/>` },
      { id:'a15', name:'Hook Animation Frame 1', cat:'illustrations', type:'PNG', format:'PNG', dims:'1920 × 1080', duration:null, usage:1, provenance:'AI-generated · Scene 1', provenanceType:'ai', tags:['hook','scene-1','animation'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><circle cx="100" cy="100" r="40" fill="none" stroke="#7568F5" stroke-width="3" stroke-dasharray="4 4"/><circle cx="100" cy="100" r="20" fill="#F0B45B"/>` },
      { id:'a16', name:'Scene 2 Background', cat:'illustrations', type:'SVG', format:'SVG', dims:'1920 × 1080', duration:null, usage:1, provenance:'AI-generated · Scene 2', provenanceType:'ai', tags:['background','scene-2'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="0" y="0" width="200" height="100" fill="#151821"/><rect x="0" y="100" width="200" height="100" fill="#20242F"/><circle cx="160" cy="40" r="14" fill="#F0B45B" opacity="0.8"/>` },
      { id:'a17', name:'Light Bulb Glow', cat:'illustrations', type:'SVG', format:'SVG', dims:'512 × 512', duration:null, usage:2, provenance:'AI-generated · Reusable', provenanceType:'ai', tags:['bulb','energy','light','reusable'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><circle cx="100" cy="80" r="30" fill="#F0B45B" opacity="0.3"/><circle cx="100" cy="80" r="18" fill="#F0B45B"/><rect x="85" y="105" width="30" height="20" rx="3" fill="#151821" stroke="#969CAB" stroke-width="2"/>` },
      { id:'a18', name:'Wire Coil Icon', cat:'illustrations', type:'SVG', format:'SVG', dims:'512 × 512', duration:null, usage:1, provenance:'Drawn by Ismail · Scene 4', provenanceType:'manual', tags:['coil','scene-4','electric','reusable'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><g stroke="#7568F5" stroke-width="3" fill="none"><circle cx="60" cy="100" r="14"/><circle cx="86" cy="100" r="14"/><circle cx="112" cy="100" r="14"/><circle cx="138" cy="100" r="14"/></g><line x1="40" y1="100" x2="46" y2="100" stroke="#7568F5" stroke-width="3"/><line x1="152" y1="100" x2="160" y2="100" stroke="#7568F5" stroke-width="3"/>` },

      // Images (stock photography)
      { id:'a19', name:'Solar Farm Aerial', cat:'images', type:'Image', format:'JPG', dims:'3840 × 2160', duration:null, usage:1, provenance:'Stock · Unsplash', provenanceType:'stock', tags:['solar','aerial','farm','scene-1'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="0" y="0" width="200" height="100" fill="#151821"/><rect x="0" y="100" width="200" height="100" fill="#20242F"/><circle cx="160" cy="40" r="16" fill="#F0B45B"/><g fill="#7568F5" opacity="0.6"><rect x="20" y="120" width="20" height="40"/><rect x="50" y="120" width="20" height="40"/><rect x="80" y="120" width="20" height="40"/><rect x="110" y="120" width="20" height="40"/></g>` },
      { id:'a20', name:'Battery Close-up', cat:'images', type:'Image', format:'JPG', dims:'2560 × 1920', duration:null, usage:0, provenance:'Stock · Pexels', provenanceType:'stock', tags:['battery','closeup','scene-4'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="40" y="60" width="120" height="80" rx="6" fill="#151821" stroke="#969CAB" stroke-width="2"/><rect x="55" y="75" width="90" height="6" fill="#36C99A"/><rect x="55" y="90" width="60" height="4" fill="#969CAB"/><rect x="55" y="100" width="80" height="4" fill="#969CAB"/><circle cx="100" cy="125" r="6" fill="#F0B45B"/>` },
      { id:'a21', name:'Rooftop Installation', cat:'images', type:'Image', format:'JPG', dims:'3840 × 2160', duration:null, usage:0, provenance:'Stock · Pixabay', provenanceType:'stock', tags:['rooftop','installation','scene-2'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><polygon points="0,140 200,60 200,200 0,200" fill="#20242F"/><polygon points="0,140 200,60 200,80 0,160" fill="#151821"/><g stroke="#7568F5" stroke-width="2" fill="none"><rect x="60" y="100" width="30" height="20"/><rect x="100" y="85" width="30" height="20"/></g>` },
      { id:'a22', name:'Inverter Wall Mount', cat:'images', type:'Image', format:'PNG', dims:'1920 × 1080', duration:null, usage:0, provenance:'Stock · Unsplash', provenanceType:'stock', tags:['inverter','wall','scene-5'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="60" y="50" width="80" height="100" rx="4" fill="#151821" stroke="#969CAB" stroke-width="2"/><rect x="75" y="65" width="50" height="4" fill="#36C99A"/><rect x="75" y="80" width="40" height="3" fill="#969CAB"/><rect x="75" y="90" width="30" height="3" fill="#969CAB"/><circle cx="100" cy="120" r="6" fill="#F0B45B"/>` },
      { id:'a23', name:'Sunset Glow Backdrop', cat:'images', type:'Image', format:'JPG', dims:'3840 × 2160', duration:null, usage:1, provenance:'Stock · Pexels', provenanceType:'stock', tags:['sunset','backdrop','scene-1'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><defs><linearGradient id="sunset1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F0B45B"/><stop offset="1" stop-color="#EF6B73"/></linearGradient></defs><rect x="0" y="40" width="200" height="80" fill="url(#sunset1)" opacity="0.5"/><circle cx="100" cy="80" r="20" fill="#F0B45B" opacity="0.8"/><rect x="0" y="120" width="200" height="80" fill="#0B0D12"/>` },

      // Video clips
      { id:'a24', name:'Panel Installation B-roll', cat:'video', type:'Video', format:'MP4', dims:'1920 × 1080', duration:'00:14', usage:0, provenance:'Stock · Coverr', provenanceType:'stock', tags:['installation','broll','scene-2'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="20" y="30" width="160" height="90" rx="4" fill="#151821" stroke="#292D37"/><g stroke="#7568F5" stroke-width="2" fill="none"><rect x="40" y="50" width="30" height="20"/><rect x="80" y="50" width="30" height="20"/><rect x="120" y="50" width="30" height="20"/></g><circle cx="160" cy="140" r="10" fill="#F0B45B"/><polygon points="90,155 90,170 105,162" fill="#F4F5F8"/>` },
      { id:'a25', name:'Sun Timelapse', cat:'video', type:'Video', format:'MP4', dims:'1920 × 1080', duration:'00:08', usage:1, provenance:'Stock · Mixkit', provenanceType:'stock', tags:['sun','timelapse','scene-1'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="20" y="30" width="160" height="90" rx="4" fill="#151821" stroke="#292D37"/><circle cx="100" cy="75" r="14" fill="#F0B45B"/><g stroke="#F0B45B" stroke-width="1.5" stroke-linecap="round" opacity="0.6"><line x1="100" y1="50" x2="100" y2="56"/><line x1="100" y1="94" x2="100" y2="100"/><line x1="74" y1="75" x2="80" y2="75"/><line x1="120" y1="75" x2="126" y2="75"/></g><polygon points="90,155 90,170 105,162" fill="#F4F5F8"/>` },
      { id:'a26', name:'Meter Reading Closeup', cat:'video', type:'Video', format:'MP4', dims:'1920 × 1080', duration:'00:06', usage:0, provenance:'Stock · Coverr', provenanceType:'stock', tags:['meter','closeup','scene-5'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="20" y="30" width="160" height="90" rx="4" fill="#151821" stroke="#292D37"/><circle cx="100" cy="75" r="20" fill="#0B0D12" stroke="#36C99A" stroke-width="2"/><line x1="100" y1="75" x2="110" y2="65" stroke="#36C99A" stroke-width="2"/><text x="80" y="115" fill="#36C99A" font-family="JetBrains Mono" font-size="10">220V</text><polygon points="90,155 90,170 105,162" fill="#F4F5F8"/>` },

      // Voice & VO (audio)
      { id:'a27', name:'VO Take 1 — Hook', cat:'audio', type:'Voice & VO', format:'WAV', dims:'44.1 kHz · stereo', duration:'00:14', usage:1, provenance:'Cloned voice · Ismail', provenanceType:'ai', tags:['vo','hook','scene-1','voice'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="20" y="40" width="160" height="120" rx="4" fill="#151821" stroke="#292D37"/><g fill="#7568F5"><rect x="35" y="100" width="3" height="10"/><rect x="42" y="95" width="3" height="20"/><rect x="49" y="85" width="3" height="40"/><rect x="56" y="75" width="3" height="60"/><rect x="63" y="85" width="3" height="40"/><rect x="70" y="95" width="3" height="20"/><rect x="77" y="80" width="3" height="50"/><rect x="84" y="70" width="3" height="70"/><rect x="91" y="85" width="3" height="40"/><rect x="98" y="90" width="3" height="30"/><rect x="105" y="75" width="3" height="60"/><rect x="112" y="80" width="3" height="50"/><rect x="119" y="95" width="3" height="20"/><rect x="126" y="85" width="3" height="40"/><rect x="133" y="75" width="3" height="60"/><rect x="140" y="90" width="3" height="30"/><rect x="147" y="100" width="3" height="10"/><rect x="154" y="95" width="3" height="20"/></g>` },
      { id:'a28', name:'VO Take 2 — Hook', cat:'audio', type:'Voice & VO', format:'WAV', dims:'44.1 kHz · stereo', duration:'00:13', usage:0, provenance:'Cloned voice · Ismail', provenanceType:'ai', tags:['vo','hook','scene-1','voice'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="20" y="40" width="160" height="120" rx="4" fill="#151821" stroke="#292D37"/><g fill="#36C99A"><rect x="35" y="95" width="3" height="20"/><rect x="42" y="85" width="3" height="40"/><rect x="49" y="75" width="3" height="60"/><rect x="56" y="80" width="3" height="50"/><rect x="63" y="90" width="3" height="30"/><rect x="70" y="75" width="3" height="60"/><rect x="77" y="70" width="3" height="70"/><rect x="84" y="85" width="3" height="40"/><rect x="91" y="95" width="3" height="20"/><rect x="98" y="85" width="3" height="40"/><rect x="105" y="75" width="3" height="60"/><rect x="112" y="80" width="3" height="50"/><rect x="119" y="95" width="3" height="20"/><rect x="126" y="90" width="3" height="30"/><rect x="133" y="85" width="3" height="40"/><rect x="140" y="95" width="3" height="20"/><rect x="147" y="100" width="3" height="10"/></g>` },
      { id:'a29', name:'VO Take 3 — Scene 3', cat:'audio', type:'Voice & VO', format:'WAV', dims:'44.1 kHz · stereo', duration:'00:18', usage:0, provenance:'Cloned voice · Ismail · 1.2s drift', provenanceType:'ai', tags:['vo','scene-3','voice','drift'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="20" y="40" width="160" height="120" rx="4" fill="#151821" stroke="#292D37"/><g fill="#F0B45B"><rect x="35" y="95" width="3" height="20"/><rect x="42" y="85" width="3" height="40"/><rect x="49" y="70" width="3" height="70"/><rect x="56" y="80" width="3" height="50"/><rect x="63" y="75" width="3" height="60"/><rect x="70" y="65" width="3" height="80"/><rect x="77" y="80" width="3" height="50"/><rect x="84" y="90" width="3" height="30"/><rect x="91" y="75" width="3" height="60"/><rect x="98" y="85" width="3" height="40"/><rect x="105" y="70" width="3" height="70"/><rect x="112" y="80" width="3" height="50"/><rect x="119" y="90" width="3" height="30"/><rect x="126" y="75" width="3" height="60"/><rect x="133" y="85" width="3" height="40"/><rect x="140" y="95" width="3" height="20"/><rect x="147" y="100" width="3" height="10"/></g>` },

      // Music
      { id:'a30', name:'Curious Ambient Bed', cat:'music', type:'Music', format:'MP3', dims:'320 kbps · stereo', duration:'02:14', usage:1, provenance:'Stock · Pixabay Music', provenanceType:'stock', tags:['ambient','bed','curious'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="20" y="40" width="160" height="120" rx="4" fill="#151821" stroke="#292D37"/><g fill="#7568F5" opacity="0.7"><rect x="30" y="100" width="2" height="8"/><rect x="35" y="95" width="2" height="18"/><rect x="40" y="92" width="2" height="24"/><rect x="45" y="88" width="2" height="32"/><rect x="50" y="85" width="2" height="38"/><rect x="55" y="80" width="2" height="48"/><rect x="60" y="78" width="2" height="52"/><rect x="65" y="75" width="2" height="58"/><rect x="70" y="78" width="2" height="52"/><rect x="75" y="80" width="2" height="48"/><rect x="80" y="82" width="2" height="44"/><rect x="85" y="85" width="2" height="38"/><rect x="90" y="88" width="2" height="32"/><rect x="95" y="92" width="2" height="24"/><rect x="100" y="95" width="2" height="18"/><rect x="105" y="100" width="2" height="8"/><rect x="110" y="95" width="2" height="18"/><rect x="115" y="90" width="2" height="28"/><rect x="120" y="85" width="2" height="38"/><rect x="125" y="80" width="2" height="48"/><rect x="130" y="78" width="2" height="52"/><rect x="135" y="80" width="2" height="48"/><rect x="140" y="85" width="2" height="38"/><rect x="145" y="90" width="2" height="28"/><rect x="150" y="95" width="2" height="18"/><rect x="155" y="100" width="2" height="8"/><rect x="160" y="105" width="2" height="4"/><rect x="165" y="108" width="2" height="2"/></g>` },
      { id:'a31', name:'Reveal Sting', cat:'music', type:'Music', format:'WAV', dims:'44.1 kHz · stereo', duration:'00:04', usage:0, provenance:'Stock · Freesound', provenanceType:'stock', tags:['sting','reveal','transition'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="20" y="40" width="160" height="120" rx="4" fill="#151821" stroke="#292D37"/><g fill="#36C99A"><rect x="60" y="98" width="3" height="14"/><rect x="68" y="92" width="3" height="26"/><rect x="76" y="80" width="3" height="50"/><rect x="84" y="65" width="3" height="80"/><rect x="92" y="50" width="3" height="110"/><rect x="100" y="60" width="3" height="90"/><rect x="108" y="75" width="3" height="60"/><rect x="116" y="88" width="3" height="34"/><rect x="124" y="98" width="3" height="14"/></g>` },
      { id:'a32', name:'Outro Theme', cat:'music', type:'Music', format:'MP3', dims:'320 kbps · stereo', duration:'00:18', usage:0, provenance:'Stock · Pixabay Music', provenanceType:'stock', tags:['outro','theme','scene-6'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="20" y="40" width="160" height="120" rx="4" fill="#151821" stroke="#292D37"/><g fill="#F0B45B" opacity="0.85"><rect x="30" y="100" width="2" height="10"/><rect x="36" y="95" width="2" height="20"/><rect x="42" y="90" width="2" height="30"/><rect x="48" y="85" width="2" height="40"/><rect x="54" y="80" width="2" height="50"/><rect x="60" y="75" width="2" height="60"/><rect x="66" y="70" width="2" height="70"/><rect x="72" y="65" width="2" height="80"/><rect x="78" y="70" width="2" height="70"/><rect x="84" y="75" width="2" height="60"/><rect x="90" y="80" width="2" height="50"/><rect x="96" y="85" width="2" height="40"/><rect x="102" y="90" width="2" height="30"/><rect x="108" y="95" width="2" height="20"/><rect x="114" y="98" width="2" height="14"/><rect x="120" y="100" width="2" height="10"/><rect x="126" y="102" width="2" height="6"/><rect x="132" y="104" width="2" height="2"/></g>` },

      // Sound effects
      { id:'a33', name:'Electric Hum', cat:'sfx', type:'Sound effect', format:'WAV', dims:'44.1 kHz · mono', duration:'00:06', usage:1, provenance:'Stock · Freesound', provenanceType:'stock', tags:['electric','hum','ambient'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="20" y="40" width="160" height="120" rx="4" fill="#151821" stroke="#292D37"/><g fill="#7568F5" opacity="0.8"><rect x="30" y="98" width="2" height="14"/><rect x="34" y="95" width="2" height="20"/><rect x="38" y="92" width="2" height="26"/><rect x="42" y="98" width="2" height="14"/><rect x="46" y="95" width="2" height="20"/><rect x="50" y="92" width="2" height="26"/><rect x="54" y="98" width="2" height="14"/><rect x="58" y="95" width="2" height="20"/><rect x="62" y="92" width="2" height="26"/><rect x="66" y="98" width="2" height="14"/><rect x="70" y="95" width="2" height="20"/><rect x="74" y="92" width="2" height="26"/><rect x="78" y="98" width="2" height="14"/><rect x="82" y="95" width="2" height="20"/><rect x="86" y="92" width="2" height="26"/><rect x="90" y="98" width="2" height="14"/><rect x="94" y="95" width="2" height="20"/><rect x="98" y="92" width="2" height="26"/><rect x="102" y="98" width="2" height="14"/><rect x="106" y="95" width="2" height="20"/><rect x="110" y="92" width="2" height="26"/><rect x="114" y="98" width="2" height="14"/><rect x="118" y="95" width="2" height="20"/><rect x="122" y="92" width="2" height="26"/><rect x="126" y="98" width="2" height="14"/><rect x="130" y="95" width="2" height="20"/><rect x="134" y="92" width="2" height="26"/><rect x="138" y="98" width="2" height="14"/><rect x="142" y="95" width="2" height="20"/><rect x="146" y="92" width="2" height="26"/><rect x="150" y="98" width="2" height="14"/><rect x="154" y="95" width="2" height="20"/><rect x="158" y="92" width="2" height="26"/><rect x="162" y="98" width="2" height="14"/><rect x="166" y="95" width="2" height="20"/><rect x="170" y="92" width="2" height="26"/><rect x="174" y="98" width="2" height="14"/></g>` },
      { id:'a34', name:'Click Confirm', cat:'sfx', type:'Sound effect', format:'WAV', dims:'44.1 kHz · mono', duration:'00:01', usage:3, provenance:'Stock · Mixkit', provenanceType:'stock', tags:['click','ui','confirm'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="20" y="40" width="160" height="120" rx="4" fill="#151821" stroke="#292D37"/><g fill="#36C99A"><rect x="90" y="98" width="3" height="14"/><rect x="96" y="88" width="3" height="34"/><rect x="102" y="70" width="3" height="70"/><rect x="108" y="85" width="3" height="40"/><rect x="114" y="95" width="3" height="20"/></g>` },
      { id:'a35', name:'Whoosh Transition', cat:'sfx', type:'Sound effect', format:'WAV', dims:'44.1 kHz · stereo', duration:'00:02', usage:2, provenance:'Stock · Freesound', provenanceType:'stock', tags:['whoosh','transition','swoosh'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="20" y="40" width="160" height="120" rx="4" fill="#151821" stroke="#292D37"/><path d="M30 100 Q 80 60 100 100 Q 120 140 170 100" stroke="#F0B45B" stroke-width="2" fill="none"/><g fill="#F0B45B" opacity="0.6"><rect x="40" y="98" width="2" height="14"/><rect x="55" y="92" width="2" height="26"/><rect x="70" y="84" width="2" height="42"/><rect x="85" y="78" width="2" height="54"/><rect x="100" y="80" width="2" height="50"/><rect x="115" y="86" width="2" height="38"/><rect x="130" y="92" width="2" height="26"/><rect x="145" y="98" width="2" height="14"/></g>` },
      { id:'a36', name:'Spark Zap', cat:'sfx', type:'Sound effect', format:'WAV', dims:'44.1 kHz · mono', duration:'00:01', usage:1, provenance:'Stock · Mixkit', provenanceType:'stock', tags:['spark','zap','electric'],
        thumb:`<rect width="200" height="200" fill="#0B0D12"/><rect x="20" y="40" width="160" height="120" rx="4" fill="#151821" stroke="#292D37"/><path d="M40 100 L 60 80 L 70 95 L 90 70 L 100 90 L 120 60 L 130 85 L 160 75" stroke="#F0B45B" stroke-width="2" fill="none" stroke-linejoin="round"/><g fill="#F0B45B"><circle cx="40" cy="100" r="2"/><circle cx="160" cy="75" r="2"/></g>` }
    ];

    const CAT_LABELS = {
      illustrations: 'Illustrations',
      images: 'Images',
      video: 'Video clips',
      audio: 'Voice & VO',
      music: 'Music',
      sfx: 'Sound effects',
      'drawing-ready': 'Drawing-ready',
      uploads: 'User uploads',
      generated: 'Generated assets'
    };

    let currentCat = 'illustrations';
    let selectedAsset = null;

    function assetsInCategory(cat) {
      if (cat === 'illustrations') return ASSETS.filter(a => a.cat === 'illustrations' || a.cat === 'drawing-ready');
      if (cat === 'generated') return ASSETS.filter(a => a.provenanceType === 'ai');
      if (cat === 'uploads') return ASSETS.filter(a => a.provenanceType === 'manual');
      if (cat === 'drawing-ready') return ASSETS.filter(a => a.cat === 'drawing-ready' || a.tags.includes('reusable'));
      return ASSETS.filter(a => a.cat === cat);
    }

    function typeBadgeClass(type) {
      if (type === 'Illustration') return 'badge--primary';
      if (type === 'Image') return 'badge--neutral';
      if (type === 'Video') return 'badge--success';
      if (type === 'Audio' || type === 'Voice & VO') return 'badge--warning';
      if (type === 'Music') return 'badge--warning';
      if (type === 'Sound effect') return 'badge--neutral';
      return 'badge--neutral';
    }

    function renderGrid() {
      const list = assetsInCategory(currentCat);
      const grid = document.getElementById('assetGrid');
      document.getElementById('resultsTitle').textContent = CAT_LABELS[currentCat];
      document.getElementById('resultsMeta').textContent = `${list.length} assets · sorted by recently added`;
      if (list.length === 0) {
        grid.innerHTML = `<div class="asset-empty"><strong>No assets in this category yet</strong><br>Upload files or generate with AI to populate this category.</div>`;
        return;
      }
      grid.innerHTML = list.map(a => `
        <article class="asset-card ${selectedAsset === a.id ? 'is-selected' : ''}" data-id="${a.id}" onclick="selectAsset('${a.id}')">
          <div class="asset-card__thumb">
            <svg class="scene-art" viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${a.thumb}</svg>
            <span class="badge ${typeBadgeClass(a.type)} asset-card__type">${a.format}</span>
            ${a.duration ? `<span class="asset-card__duration">${a.duration}</span>` : ''}
            <div class="asset-card__overlay">
              <button class="asset-card__play" onclick="event.stopPropagation();previewAsset('${a.id}')" aria-label="Preview"><i data-lucide="play" data-size="16"></i></button>
            </div>
            <div class="asset-card__check"><i data-lucide="check" data-size="14"></i></div>
          </div>
          <div class="asset-card__body">
            <span class="asset-card__name">${esc(a.name)}</span>
            <div class="asset-card__meta">
              <span>${a.format}</span>
              <span class="asset-card__usage"><i data-lucide="layers" data-size="10"></i> ${a.usage}</span>
            </div>
          </div>
        </article>
      `).join('');
      renderIcons(grid);
    }

    function renderInspector() {
      const ins = document.getElementById('inspector');
      if (!selectedAsset) {
        ins.innerHTML = `
          <div class="inspector__head"><span class="inspector__title">Inspector</span></div>
          <div class="inspector__empty">
            <div class="inspector__empty-icon"><i data-lucide="mouse-pointer" data-size="22"></i></div>
            <div><strong style="color:var(--text)">No asset selected</strong></div>
            <div class="text-xs text-tertiary">Click any asset in the grid to view its details, provenance, and usage.</div>
          </div>`;
        renderIcons(ins);
        return;
      }
      const a = ASSETS.find(x => x.id === selectedAsset);
      if (!a) return;
      const provenanceLabel = a.provenanceType === 'ai'
        ? `<i data-lucide="sparkles" data-size="14"></i> <strong>AI-generated</strong> — ${a.provenance.replace('AI-generated · ','')}`
        : `<i data-lucide="user" data-size="14"></i> <strong>Manually drawn</strong> — ${a.provenance.replace('Drawn by Ismail · ','')} by Ismail`;
      ins.innerHTML = `
        <div class="inspector__head">
          <span class="inspector__title">Inspector</span>
          <div class="row row--gap-1">
            <button class="tool-btn" data-tip="Copy asset ID" onclick="App.toast('Asset ID copied','success')"><i data-lucide="copy" data-size="14"></i></button>
            <button class="tool-btn" data-tip="More actions" onclick="App.toast('Asset menu','neutral')"><i data-lucide="more-horizontal" data-size="14"></i></button>
          </div>
        </div>
        <div class="inspector__body">
          <div class="inspector__preview">
            <svg class="scene-art" viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${a.thumb}</svg>
            <button class="inspector__preview-play" onclick="previewAsset('${a.id}')" aria-label="Preview"><i data-lucide="play" data-size="18"></i></button>
            <div class="inspector__preview-controls">
              <button class="tool-btn" style="width:24px;height:24px;color:var(--text)" onclick="App.toast('Playing preview…','neutral')"><i data-lucide="play" data-size="12"></i></button>
              <span class="mono">00:00</span>
              <div class="inspector__preview-bar"></div>
              <span class="mono">${a.duration || '00:00'}</span>
              <button class="tool-btn" style="width:24px;height:24px;color:var(--text-secondary)" onclick="App.toast('Looping enabled','neutral')"><i data-lucide="refresh-cw" data-size="12"></i></button>
              <button class="tool-btn" style="width:24px;height:24px;color:var(--text-secondary)" onclick="App.toast('Volume 80%','neutral')"><i data-lucide="volume-2" data-size="12"></i></button>
            </div>
          </div>

          <div>
            <div class="inspector__name">${esc(a.name)}</div>
            <div class="inspector__sub">${a.type} · ${a.format}</div>
          </div>

          <div class="meta-grid">
            <div class="meta-grid__item"><span class="meta-grid__label">Format</span><span class="meta-grid__value mono">${a.format}</span></div>
            <div class="meta-grid__item"><span class="meta-grid__label">${a.duration ? 'Duration' : 'Dimensions'}</span><span class="meta-grid__value mono">${a.duration || a.dims}</span></div>
            <div class="meta-grid__item"><span class="meta-grid__label">Usage count</span><span class="meta-grid__value">${a.usage} ${a.usage === 1 ? 'project' : 'projects'}</span></div>
            <div class="meta-grid__item"><span class="meta-grid__label">Size</span><span class="meta-grid__value mono">${(Math.random()*180+24).toFixed(0)} KB</span></div>
          </div>

          <div>
            <div class="inspector__section-title">Provenance</div>
            <div class="provenance">${provenanceLabel}</div>
          </div>

          <div>
            <div class="inspector__section-title">Tags</div>
            <div class="tag-row">
              ${a.tags.map(t => `<span class="badge badge--neutral">${t}</span>`).join('')}
              <button class="btn btn--ghost btn--sm" onclick="App.toast('Add tag','neutral')"><i data-lucide="plus" data-size="12"></i></button>
            </div>
          </div>

          ${a.usage > 0 ? `
          <div>
            <div class="inspector__section-title">Used in ${a.usage} ${a.usage === 1 ? 'project' : 'projects'}</div>
            <div class="usage-list">
              <div class="usage-row" onclick="App.navigate('project-overview.html')">
                <div class="usage-row__thumb"><svg viewBox="0 0 24 24" width="24" height="24"><rect width="24" height="24" fill="#151821"/><circle cx="18" cy="6" r="3" fill="#F0B45B"/></svg></div>
                <div class="usage-row__title truncate">Solar Power System</div>
                <span class="usage-row__meta">Scene 2</span>
              </div>
              ${a.usage > 1 ? `
              <div class="usage-row" onclick="App.navigate('project-overview.html')">
                <div class="usage-row__thumb"><svg viewBox="0 0 24 24" width="24" height="24"><rect width="24" height="24" fill="#151821"/><rect x="4" y="8" width="16" height="10" fill="#36C99A" opacity="0.5"/></svg></div>
                <div class="usage-row__title truncate">Photosynthesis Explainer</div>
                <span class="usage-row__meta">Scene 3</span>
              </div>` : ''}
            </div>
          </div>` : `
          <div>
            <div class="inspector__section-title">Usage</div>
            <div class="provenance" style="background:var(--warning-tint);border-color:rgba(240,180,91,0.32)">
              <i data-lucide="info" data-size="14" style="color:var(--warning)"></i>
              <div><strong style="color:var(--warning)">Not used yet</strong><div style="font-size:var(--text-xs);color:var(--text-secondary);margin-top:2px">Drag into a scene or click Insert to add to current project.</div></div>
            </div>
          </div>`}
        </div>

        <div class="inspector__actions">
          <button class="btn btn--primary btn--sm btn--block" onclick="App.toast('Inserting asset into Scene 2…','success')"><i data-lucide="plus" data-size="12"></i> Insert into Scene 2</button>
          <button class="btn btn--secondary btn--sm" onclick="App.toast('Downloading ${a.format}…','neutral')"><i data-lucide="download" data-size="12"></i></button>
          <button class="btn btn--secondary btn--sm" onclick="App.toast('Duplicating asset…','neutral')"><i data-lucide="copy" data-size="12"></i></button>
          <button class="btn btn--ghost btn--sm" aria-label="Delete asset" data-testid="asset-delete" onclick="deleteAsset('${a.id}')"><i data-lucide="trash" data-size="12"></i></button>
        </div>
      `;
      renderIcons(ins);
    }

    function selectAsset(id) {
      selectedAsset = id;
      renderGrid();
      renderInspector();
    }

    function deleteAsset(id) {
      // UX-02-FI-R4 (WP3-B): dependency-protected deletion. A reusable
      // asset that active scenes still place cannot be silently deleted —
      // the shared WCAG dialog names the dependent productions and the
      // clear distinction between the reusable asset and its scene
      // placements. Unreferenced assets delete immediately.
      const a = ASSETS.find(x => x.id === id);
      if (!a) return false;
      const usage = (window.UxState && typeof UxState.assetUsageScan === 'function')
        ? UxState.assetUsageScan(id) : [];
      if (usage.length) {
        dependencyRefusal(a, usage);
        return false;
      }
      const idx = ASSETS.findIndex(x => x.id === id);
      if (idx >= 0) ASSETS.splice(idx, 1);
      selectedAsset = null;
      renderGrid();
      renderInspector();
      App.toast(`Asset deleted`, 'success');
      return true;
    }

    function dependencyRefusal(asset, usage) {
      const modal = document.getElementById('depRefusalModal');
      if (!modal) { App.toast('Deletion refused — asset is referenced by scene placements', 'error'); return; }
      document.getElementById('depAssetName').textContent = asset.name;
      const list = document.getElementById('depUsageList');
      list.textContent = '';
      usage.slice(0, 6).forEach(u => {
        const li = document.createElement('li');
        li.textContent = u.projectTitle + ' — scene ' + (u.sceneIndex + 1) +
          ', placement ' + u.objectId + ' (asset ' + u.assetId + ')';
        list.appendChild(li);
      });
      const extra = usage.length > 6 ? usage.length - 6 : 0;
      const more = document.getElementById('depUsageMore');
      more.textContent = extra ? ('… and ' + extra + ' more dependent placement(s)') : '';
      document.getElementById('depDistinction').textContent =
        'The reusable asset (' + asset.name + ') stays in the library; the scene placements (' +
        usage.length + ') referencing it stay intact. Remove the placements in the studio first — ' +
        'deleting a placement is always permitted; deleting the referenced asset is not.';
      openModal('depRefusalModal');
      App.toast('Deletion refused — ' + usage.length + ' scene placement(s) depend on this asset', 'error');
    }

    function previewAsset(id) {
      const a = ASSETS.find(x => x.id === id);
      if (a) App.toast(`Previewing "${esc(a.name)}"`, 'neutral');
    }

    function mockFilePicker() {
      App.toast('File picker opened — select files to upload', 'neutral');
      // UX-02-FI-R4 (WP3-D): the optional asset-name field is real user
      // input; the grid renders names through esc() so supplied markup
      // must stay inert text.
      const nameInput = document.getElementById('uploadName');
      const customName = nameInput ? nameInput.value.trim() : '';
      // Simulate an upload happening
      setTimeout(() => {
        const newAsset = {
          id: 'a' + (ASSETS.length + 1).toString().padStart(2, '0'),
          name: customName || ('Uploaded Asset ' + (ASSETS.length + 1)),
          cat: currentCat,
          type: 'Illustration',
          format: 'SVG',
          dims: '1920 × 1080',
          duration: null,
          usage: 0,
          provenance: 'User upload · just now',
          provenanceType: 'manual',
          tags: ['uploaded', currentCat],
          thumb: `<rect width="200" height="200" fill="#0B0D12"/><rect x="40" y="40" width="120" height="120" rx="6" fill="#151821" stroke="#7568F5" stroke-width="3" stroke-dasharray="6 6"/><text x="60" y="105" fill="#7568F5" font-family="Inter" font-weight="700" font-size="14">NEW</text>`
        };
        ASSETS.unshift(newAsset);
        closeModal('uploadModal');
        renderGrid();
        App.toast(`Uploaded "${newAsset.name}"`, 'success');
      }, 1100);
    }

    function removeChip(el) {
      el.closest('.filter-chip').remove();
      App.toast('Filter removed', 'neutral');
    }

    // === Category navigation ===
    document.querySelectorAll('.cat-item').forEach(item => {
      item.addEventListener('click', () => {
        document.querySelectorAll('.cat-item').forEach(i => i.classList.remove('is-active'));
        item.classList.add('is-active');
        currentCat = item.dataset.cat;
        selectedAsset = null;
        renderGrid();
        renderInspector();
      });
    });

    // === Grid density toggle ===
    document.getElementById('gridDensity').addEventListener('click', e => {
      const btn = e.target.closest('.segmented__btn');
      if (!btn) return;
      document.querySelectorAll('#gridDensity .segmented__btn').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      const grid = document.getElementById('assetGrid');
      if (btn.dataset.density === 'compact') {
        grid.style.gridTemplateColumns = 'repeat(auto-fill, minmax(140px, 1fr))';
      } else {
        grid.style.gridTemplateColumns = 'repeat(auto-fill, minmax(180px, 1fr))';
      }
    });

    // === Modal ===
    // UX-02-FI-R3 (WP6): dialogs run through the ONE shared WCAG machinery
    // (UxApp — focus trap, inert background, Escape, focus restoration).
    // The class toggles remain only as the degraded no-module fallback.
    function openModal(id) {
      if (window.UxApp && typeof UxApp.openModal === 'function') { UxApp.openModal(id); return; }
      document.getElementById(id).classList.add('is-open');
    }
    function closeModal(id) {
      if (window.UxApp && typeof UxApp.closeModal === 'function') { UxApp.closeModal(id); return; }
      document.getElementById(id).classList.remove('is-open');
    }
    document.querySelectorAll('.modal-overlay').forEach(ov => {
      ov.addEventListener('click', e => {
        if (e.target === ov) {
          if (window.UxApp && typeof UxApp.closeModal === 'function') UxApp.closeModal(ov.id);
          else ov.classList.remove('is-open');
        }
      });
    });

    // === Search ===
    document.getElementById('assetSearch').addEventListener('input', e => {
      const q = e.target.value.trim().toLowerCase();
      const grid = document.getElementById('assetGrid');
      const cards = grid.querySelectorAll('.asset-card');
      let visible = 0;
      cards.forEach(c => {
        const a = ASSETS.find(x => x.id === c.dataset.id);
        if (!a) return;
        const match = !q || a.name.toLowerCase().includes(q) || a.tags.some(t => t.includes(q)) || a.format.toLowerCase().includes(q);
        c.style.display = match ? '' : 'none';
        if (match) visible++;
      });
      document.getElementById('resultsMeta').textContent = `${visible} of ${cards.length} assets · sorted by recently added`;
    });

    // === Initial render ===
    renderGrid();
    renderInspector();

// Export functions called via HTML onclick attributes (satisfies no-unused-vars)
globalThis.selectAsset = selectAsset;
globalThis.deleteAsset = deleteAsset;
globalThis.previewAsset = previewAsset;
globalThis.mockFilePicker = mockFilePicker;
globalThis.removeChip = removeChip;
globalThis.openModal = openModal;

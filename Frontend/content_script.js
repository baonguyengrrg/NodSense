const EXT_NAME = "NodSense";
const GEMINI_API_KEY = "AIzaSyCqCBKzJIEFgyFn3Osg3F9ZiHYDUsXA-yE"; 

let dashboardEl = null;
let currentCommentData = null; 

let isDragging = false;
let currentX, currentY, initialX, initialY;
let xOffset = 0, yOffset = 0;

function init() {
  createDashboardHTML();
  setupDocsObserver();
}

// ==========================================
// 1. INJECT NÚT N (VỊ TRÍ AN TOÀN)
// ==========================================
function setupDocsObserver() {
  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType === 1) {
          const blocks = node.querySelectorAll('.docos-replyview, .docos-anchoredreplyview');
          blocks.forEach(block => injectNodSenseButton(block));
        }
      });
    });
  });
  observer.observe(document.body, { childList: true, subtree: true });
  document.querySelectorAll('.docos-replyview, .docos-anchoredreplyview').forEach(injectNodSenseButton);
}

function injectNodSenseButton(commentBlock) {
  if (commentBlock.querySelector('.ns-trigger-btn')) return; 

  // CHIẾN THUẬT: TẠO LỀ TRÁI GIẢ 36px ĐỂ CÓ CHỖ CHỨA LOGO KHÔNG BỊ ĐÈ AVATAR
  commentBlock.style.paddingLeft = '36px';

  const btn = document.createElement('div');
  btn.className = 'ns-trigger-btn';
  btn.innerHTML = `<img src="${chrome.runtime.getURL('Logo.jpg')}" style="width: 100%; height: 100%; border-radius: 4px; object-fit: cover;">`;
  
  // CHỈNH LẠI CSS ĐỂ ĐỊNH VỊ TRONG PHẦN PADDING MỚI
  btn.style.cssText = `
    position: absolute;
    top: 12px; /* Hạ xuống một tí cho thẳng hàng với tên user */
    left: 8px; /* CHO NÓ NẰM GỌN TRONG CÁI LỀ 36px VỪA TẠO Ở TRÊN */
    width: 24px;
    height: 24px;
    cursor: pointer;
    z-index: 9999;
    border-radius: 6px;
    box-shadow: 0px 2px 6px rgba(0,0,0,0.3); /* Thêm bóng đổ cho nó nổi lên 3D */
    background: #fff; /* Nền trắng lót dưới lỡ logo có viền trong suốt */
    transition: transform 0.2s ease; /* Chuẩn bị cho hiệu ứng hover */
  `;

  // Hiệu ứng hover
  btn.onmouseenter = () => btn.style.transform = "scale(1.15)";
  btn.onmouseleave = () => btn.style.transform = "scale(1)";

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    
    // ==========================================
    // LOGIC TÁCH DỮ LIỆU CHUẨN CỦA MÀY (GIỮ NGUYÊN)
    // ==========================================
    const nameEl = commentBlock.querySelector('.docos-authorname, .docos-author');
    const timeEl = commentBlock.querySelector('.docos-timestamp, .docos-replyview-timestamp');
    const contentEl = commentBlock.querySelector('.docos-content-author-block-content, .docos-replyview-body');
    const imgEl = commentBlock.querySelector('img');

    let author = nameEl ? nameEl.innerText.trim() : null;
    let time = timeEl ? timeEl.innerText.trim() : null;
    const avatar = imgEl ? imgEl.src : "https://lh3.googleusercontent.com/a/default-user";
    
    let text = "";
    
    // NẾU GOOGLE DOCS GIẤU CLASS, DÙNG MẸO TÁCH DÒNG
    let rawText = commentBlock.innerText.trim();
    rawText = rawText.replace(/^N\n/, "").trim(); 
    let lines = rawText.split('\n');

    if (!author && lines.length > 0) author = lines[0];
    if (!time && lines.length > 1) time = lines[1];

    // LẤY NỘI DUNG SẠCH
    if (contentEl) {
        text = contentEl.innerText;
    } else if (lines.length > 2) {
        text = lines.slice(2).join('\n').trim();
    } else {
        text = rawText; // Fallback cuối cùng
    }

    openDashboardAndAnalyze({ 
        author: author || "Unknown User", 
        time: time || "Just now", 
        avatar: avatar, 
        text: text 
    });
  });

  commentBlock.style.position = 'relative';
  commentBlock.appendChild(btn);
}

// ==========================================
// 2. GEMINI API (FIX ĐỘ DÀI MEANING CÂN BẰNG)
// ==========================================
async function callGeminiAPI(text) {
  const cleanKey = GEMINI_API_KEY.trim();
  console.log("BÁO CÁO: Đang xài Key bắt đầu bằng =>", cleanKey.substring(0, 10) + "...");
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${cleanKey}`;
  
  // Nới lỏng prompt: 3-4 câu, viết thành đoạn văn, cấm bullet points
  const prompt = `Analyze this Google Docs comment: "${text}"
  Respond entirely in English. Format EXACTLY as JSON.
  Strict rules for fields:
  - "meaning": A clear, well-rounded explanation of the core meaning. Write a short paragraph (about 3-4 sentences). Do NOT use bullet points or numbered lists. Explain it fully but keep it unified.
  - "summary": A concise summary.
  - "reply_professional": Professional reply.
  - "reply_friendly": Friendly reply.
  - "reply_concise": Short reply.
  
  Return ONLY valid JSON format.`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
  });

  const data = await response.json();
  const jsonText = data.candidates[0].content.parts[0].text;
  return JSON.parse(jsonText.replace(/```json/g, "").replace(/```/g, "").trim());
}

// ==========================================
// 3. UI DASHBOARD (ĐÃ ÉP CỨNG LAYOUT CHỐNG ĐÈ)
// ==========================================
function createDashboardHTML() {
  if (document.getElementById('nodsense-dashboard')) return;
  dashboardEl = document.createElement('div');
  dashboardEl.id = 'nodsense-dashboard';
  dashboardEl.className = 'ns-hiddenns';

  dashboardEl.style.cssText = `
    display: flex;
    flex-direction: column;
    position: fixed;
    top: 50px;
    right: 50px;
    width: 400px;
    max-height: 550px;
    background: #1a1d21;
    border-radius: 12px;
    z-index: 999999;
    box-shadow: 0 15px 35px rgba(0,0,0,0.6);
    overflow: hidden;
    font-family: sans-serif;
  `;

  dashboardEl.innerHTML = `
    <!-- HEADER -->
    <div class="ns-header-drag-handle" style="position: relative; z-index: 10; display: flex; justify-content: space-between; align-items: center; background: #1a1d21; padding: 12px 15px; border-bottom: 1px solid #333; cursor: move; flex-shrink: 0;">
      <div class="ns-brand-ns" style="display: flex; align-items: center; gap: 10px;">
        <!-- Tăng size logo lên 26px, bo góc mượt hơn -->
        <img src="${chrome.runtime.getURL('Logo.jpg')}" style="width: 26px; height: 26px; border-radius: 6px; object-fit: cover;"> 
        <!-- Tăng font chữ lên 18px, thêm xíu khoảng cách chữ (letter-spacing) cho sang -->
        <span style="font-weight:bold; color:#3ac0a0; font-size: 18px; letter-spacing: 0.5px;">NodSense</span>
      </div>
      <div class="ns-header-right" style="display: flex; align-items: center;">
          <div id="ns-deadline-display" class="ns-hiddenns" style="font-size:12px; margin-right:10px; color:#2ecc71;"><span id="ns-dl-icon">⏱️</span> <span id="ns-dl-date"></span></div>
          <div id="ns-close-top" style="cursor:pointer; color:#e74c3c; font-weight:bold; font-size:16px; padding: 0 5px;">✖</div>
      </div>
    </div>
    
    <!-- BODY (CONTENT + SIDEBAR) -->
    <div style="display: flex; flex: 1; position: relative; overflow: hidden;">
      
      <!-- CONTENT CHÍNH -->
      <div class="ns-content-ns" style="position: relative; flex: 1; padding: 20px 15px; overflow-y: auto; background: #1a1d21; color: #fff; box-sizing: border-box; margin: 0;">
        <div class="ns-comment-header" style="display: flex; align-items: center; gap: 10px; margin-bottom: 12px;">
            <img id="ns-comment-avatar" src="" style="width: 32px; height: 32px; border-radius: 50%; object-fit: cover; border: 1px solid #444;">
            <div class="ns-comment-meta" style="display: flex; flex-direction: column;">
                <span id="ns-comment-author" style="font-weight:bold; font-size: 13px; color:#fff;"></span>
                <span id="ns-comment-time" style="font-size:10px; color:#aaa;"></span>
            </div>
        </div>
        
        <blockquote id="ns-comment-text" style="font-style:italic; color:#ccc; border-left:3px solid #3ac0a0; padding: 5px 0 5px 10px; margin:10px 0 15px 0; font-size: 13px; line-height: 1.5; background: rgba(58,192,160,0.05);">“...”</blockquote>
        
        <div id="ns-loading-state" style="color:#3ac0a0; font-size: 13px;">Analyzing with AI...</div>
        
        <div id="ns-result-state" style="display:none;">
          <div class="ns-meaning-box" style="margin-bottom: 15px; background: #23272b; padding: 10px; border-radius: 8px;">
              <strong style="color:#f1c40f; font-size: 11px;">MEANING</strong>
              <p id="ns-meaning-text" style="font-size:13px; margin-top: 5px; line-height: 1.4;"></p>
          </div>
          <div class="ns-suggestion-box" style="background:#2c3e50; padding:12px; border-radius:8px; border-left:4px solid #3ac0a0;">
              <strong style="color:#3ac0a0; font-size:11px;">🤖 SUGGESTED REPLY</strong>
              <p id="ns-suggested-reply" style="font-size:13px; margin-top:5px; line-height: 1.5;"></p>
          </div>
        </div>
        
        <div id="ns-summary-state" style="display:none; background:#23272b; padding:10px; border-radius:6px; margin-top:15px; border: 1px solid #444;">
            <strong style="font-size:11px; color:#3ac0a0;">SUMMARY</strong>
            <p id="ns-summary-text" style="font-size:13px; margin-top: 5px; line-height: 1.5;"></p>
        </div>
      </div>

      <!-- SIDEBAR ICON (ĐÃ ĐẨY XUỐNG DƯỚI BẰNG PADDING-TOP 40PX) -->
      <div class="ns-sidebar-ns" style="position: relative; width: 50px; background: #111; border-left: 1px solid #333; display: flex; flex-direction: column; align-items: center; padding-top: 40px; gap: 25px; flex-shrink: 0; box-sizing: border-box;">
        <div class="ns-icon" id="btn-tone" style="cursor:pointer; font-size:20px; position: relative;">🪄
          <div class="ns-tone-menu" id="tone-menu" style="display:none; position:absolute; right:55px; top:0; background:#2c3e50; border:1px solid #444; border-radius:8px; width:120px; z-index:100; box-shadow: 0 5px 15px rgba(0,0,0,0.5);">
              <div data-tone="reply_professional" style="padding:10px; border-bottom:1px solid #444; font-size: 12px; cursor: pointer;">Professional</div>
              <div data-tone="reply_friendly" style="padding:10px; border-bottom:1px solid #444; font-size: 12px; cursor: pointer;">Friendly</div>
              <div data-tone="reply_concise" style="padding:10px; font-size: 12px; cursor: pointer;">Concise</div>
          </div>
        </div>
        <div class="ns-icon" id="btn-summary" style="cursor:pointer; font-size:20px;">📖</div>
        <div class="ns-icon" id="btn-deadline" style="cursor:pointer; font-size:20px;">📅</div>
        <input type="date" id="ns-date-picker" style="position:absolute; visibility:hidden; width:0; height:0;">
      </div>
      
    </div>
  `;
  document.body.appendChild(dashboardEl);
  
  // Các sự kiện click
  const btnClose = document.getElementById('ns-close-top');
  btnClose.onclick = () => dashboardEl.classList.add('ns-hiddenns');
  
  // Hiệu ứng hover cho nút X
  btnClose.style.transition = "all 0.2s ease"; // Thêm độ mượt
  btnClose.onmouseenter = () => {
      btnClose.style.color = "#ff0000"; // Đỏ rực lên
      btnClose.style.transform = "scale(1.3)"; // Phóng to ra một tí cho ngầu
  };
  btnClose.onmouseleave = () => {
      btnClose.style.color = "#e74c3c"; // Trả về màu cũ khi chuột đi ra
      btnClose.style.transform = "scale(1)";
  };
  
  document.getElementById('btn-summary').onclick = () => {
    const s = document.getElementById('ns-summary-state');
    s.style.display = s.style.display === 'block' ? 'none' : 'block';
    if(currentCommentData) document.getElementById('ns-summary-text').innerText = currentCommentData.summary;
  };

  document.getElementById('btn-tone').onclick = () => {
    const m = document.getElementById('tone-menu');
    m.style.display = m.style.display === 'block' ? 'none' : 'block';
  };

  document.querySelectorAll('[data-tone]').forEach(el => {
    el.onclick = (e) => {
        if(currentCommentData) document.getElementById('ns-suggested-reply').innerText = currentCommentData[e.target.dataset.tone];
        document.getElementById('tone-menu').style.display = 'none';
    };
  });

  const btnDeadline = document.getElementById('btn-deadline');
  const datePicker = document.getElementById('ns-date-picker');
  if (btnDeadline && datePicker) {
      btnDeadline.onclick = () => datePicker.showPicker();
      datePicker.onchange = (e) => {
          const dateText = document.getElementById('ns-dl-date');
          const displayDiv = document.getElementById('ns-deadline-display');
          displayDiv.classList.remove('ns-hiddenns');
          dateText.innerText = e.target.value;
      };
  }

  setupDraggable();
}

async function openDashboardAndAnalyze(data) {
  dashboardEl.classList.remove('ns-hiddenns');
  document.getElementById('ns-comment-avatar').src = data.avatar;
  document.getElementById('ns-comment-author').innerText = data.author;
  document.getElementById('ns-comment-time').innerText = data.time;
  document.getElementById('ns-comment-text').innerText = `“${data.text}”`;
  
  document.getElementById('ns-loading-state').style.display = 'block';
  document.getElementById('ns-result-state').style.display = 'none';
  document.getElementById('ns-summary-state').style.display = 'none';

  try {
    currentCommentData = await callGeminiAPI(data.text);
    document.getElementById('ns-loading-state').style.display = 'none';
    document.getElementById('ns-result-state').style.display = 'block';
    document.getElementById('ns-meaning-text').innerText = currentCommentData.meaning;
    document.getElementById('ns-suggested-reply').innerText = currentCommentData.reply_professional;
  } catch (e) {
    document.getElementById('ns-loading-state').innerText = "API Error. Check Console.";
  }
}

function setupDraggable() {
  const d = document.getElementById('nodsense-dashboard');
  
  // Bỏ biến h đi, gắn sự kiện mousedown vào d (toàn bộ bảng)
  d.onmousedown = (e) => {
    // Trừ khi bấm vào nút X, menu, icon, hoặc các đoạn chữ (để còn bôi đen copy)
    if (e.target.closest('.ns-icon') || 
        e.target.id === 'ns-close-top' || 
        e.target.closest('.ns-tone-menu') ||
        e.target.tagName === 'P' ||
        e.target.tagName === 'STRONG' ||
        e.target.tagName === 'BLOCKQUOTE') return;

    isDragging = true;
    initialX = e.clientX - xOffset;
    initialY = e.clientY - yOffset;
  };
  
  document.onmouseup = () => { isDragging = false; initialX = currentX; initialY = currentY; };
  document.onmousemove = (e) => {
    if (isDragging) {
      currentX = e.clientX - initialX;
      currentY = e.clientY - initialY;
      xOffset = currentX; yOffset = currentY;
      d.style.transform = `translate3d(${currentX}px, ${currentY}px, 0)`;
    }
  };
}

init();
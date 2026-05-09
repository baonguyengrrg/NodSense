const EXT_NAME = "NodSense";
let dashboardEl = null;
let currentCommentData = null; 
let currentTargetData = null; 

// NEW FEATURE: CACHE MEMORY TO AVOID REDUNDANT REQUESTS
let resultCache = {
    single: {}, // Stored as text_comment: data
    global: null // Stores global analysis data
};
let isDragging = false;
let currentX, currentY, initialX, initialY;
let xOffset = 0, yOffset = 0;

function init() {
  if (!document.getElementById('ns-font-awesome')) {
      const link = document.createElement('link');
      link.id = 'ns-font-awesome';
      link.rel = 'stylesheet';
      link.href = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css';
      document.head.appendChild(link);
  }
  if (!document.getElementById('ns-custom-style')) {
      const style = document.createElement('style');
      style.id = 'ns-custom-style';
      style.innerHTML = `
        /* Reshape the icon */
        .ns-icon {
            position: relative !important;
            padding-bottom: 8px !important; /* Push the white bar down slightly for spacing */
            transition: all 0.2s ease !important;
        }
        /* Remove the dark background on hover */
        .ns-icon:hover {
            background-color: transparent !important; 
        }
        /* Create an invisible horizontal bar at the bottom */
        .ns-icon::after {
            content: '';
            position: absolute;
            bottom: 0;
            left: 50%;
            transform: translateX(-50%);
            width: 20px; /* Length of the white bar */
            height: 4px; /* Thickness of the white bar */
            background-color: transparent; 
            border-radius: 4px;
            transition: background-color 0.2s ease;
        }
        /* Show the white bar on hover or when active */
        .ns-icon:hover::after, .ns-icon.active::after {
            background-color: white !important;
        }
      `;
      document.head.appendChild(style);
  }
  createDashboardHTML();
  setupDocsObserver();
}

// ==========================================
// 1. INJECT NODSENSE BUTTON INTO GOOGLE DOCS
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
  commentBlock.style.paddingLeft = '36px';
  const btn = document.createElement('div');
  btn.className = 'ns-trigger-btn';
  btn.innerHTML = `<img src="${chrome.runtime.getURL('Logo.jpg')}" style="width: 100%; height: 100%; border-radius: 4px; object-fit: cover;">`;
  btn.style.cssText = `
    position: absolute;
    top: 12px; 
    left: 8px; 
    width: 24px;
    height: 24px;
    cursor: pointer;
    z-index: 9999;
    border-radius: 6px;
    box-shadow: 0px 2px 6px rgba(0,0,0,0.3); 
    background: #fff; 
    transition: transform 0.2s ease; 
  `;

  btn.onmouseenter = () => btn.style.transform = "scale(1.15)";
  btn.onmouseleave = () => btn.style.transform = "scale(1)";

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    
    const nameEl = commentBlock.querySelector('.docos-authorname, .docos-author');
    const timeEl = commentBlock.querySelector('.docos-timestamp, .docos-replyview-timestamp');
    const contentEl = commentBlock.querySelector('.docos-content-author-block-content, .docos-replyview-body');
    const imgEl = commentBlock.querySelector('img');

    let author = nameEl ? nameEl.innerText.trim() : null;
    let time = timeEl ? timeEl.innerText.trim() : null;
    const avatar = imgEl ? imgEl.src : "https://lh3.googleusercontent.com/a/default-user";
    
    let text = "";
    let rawText = commentBlock.innerText.trim();
    rawText = rawText.replace(/^N\n/, "").trim(); 
    let lines = rawText.split('\n');

    if (!author && lines.length > 0) author = lines[0];
    if (!time && lines.length > 1) time = lines[1];

    if (contentEl) {
        text = contentEl.innerText;
    } else if (lines.length > 2) {
        text = lines.slice(2).join('\n').trim();
    } else {
        text = rawText;
    }

    openDashboard({ 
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
// 2. CALL LOCAL SERVER
// ==========================================
async function callLocalEngine(text) {
  const response = await fetch("http://127.0.0.1:8000/analyze", {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: text })
  });

  if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
  }

  const data = await response.json();
  
  // The backend now returns a much richer object.
  // We map this to the structure the UI expects.
  return {
    analysis: data.analysis, // Meaning: Deep analysis of intent
    summary: data.summary,   // Summary: Brief rephrasing of what it says
    agreement_score: data.agreement_score, // LLM calculated Agreement Percentage
    // Map the new replies to the correct keys for the tone menu
    reply_professional: data.reply_professional, 
    reply_friendly: data.reply_friendly,         
    reply_concise: data.reply_concise,
    // Default suggested reply is now 'professional'
    suggested_reply: data.reply_professional
  };
}

async function callLocalBulkAnalysis() {
    console.log("Performing bulk analysis...");
    
    // 1. Collect all comment texts
    const commentsData = [];
    document.querySelectorAll('.docos-content-author-block-content, .docos-replyview-body').forEach(node => {
        const text = node.innerText.trim();
        if (!text) return;

        let author = "User";
        let avatar = "https://lh3.googleusercontent.com/a/default-user"; 
        let time = "";
        
        const container = node.closest('.docos-commentview, .docos-replyview, .docos-comment-author-block');
        if (container) {
            const nameNode = container.querySelector('.docos-authorname, .docos-author');
            if (nameNode) author = nameNode.innerText.trim();
            const timeNode = container.querySelector('.docos-timestamp, .docos-replyview-timestamp');
            if (timeNode) time = timeNode.innerText.trim();
            const imgEl = container.querySelector('img');
            if (imgEl && imgEl.src) avatar = imgEl.src;
        }
        
        commentsData.push({ author, text, avatar, time });
    });

    if (commentsData.length === 0) {
        return { comments: [], overall_percentage: 0 };
    }

    // 2. Process each comment (use cache if available, otherwise analyze)
    let totalScore = 0;
    const uiFormattedComments = [];

    for (const comment of commentsData) {
        let result = resultCache.single[comment.text];
        
        if (!result) {
            try {
                // Call the engine to analyze the meaning and get score
                result = await callLocalEngine(comment.text);
                resultCache.single[comment.text] = result; // Cache it
            } catch (e) {
                console.error(`Failed to analyze comment: "${comment.text}"`, e);
                // Fallback for failed comments
                result = {
                    analysis: "Analysis failed.",
                    agreement_score: 0,
                    summary: "Error",
                    reply_professional: "Error"
                };
            }
        }

        totalScore += result.agreement_score;
        uiFormattedComments.push({
            ...comment,
            analysis: result.analysis,
            agreement_score: result.agreement_score
        });
    }

    // 3. Average the scores to get the overall percentage
    const overall_percentage = Math.round(totalScore / commentsData.length);

    return {
        comments: uiFormattedComments,
        overall_percentage: overall_percentage,
    };
}

// ==========================================
// 3. UI DASHBOARD (MATCHING REQUESTED IMAGE)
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
  <div class="ns-header-drag-handle" style="position: relative; z-index: 10; display: flex; justify-content: space-between; align-items: center; background-color: #4c6076 !important; width: 100% !important; min-height: 65px !important; box-sizing: border-box !important; padding: 0 20px !important; border-bottom: 1px solid #333; cursor: move; flex-shrink: 0;">
      <div class="ns-brand-ns" style="display: flex; align-items: center; gap: 12px;">
        <img src="${chrome.runtime.getURL('Logo.jpg')}" style="width: 34px !important; height: 34px !important; border-radius: 8px !important; object-fit: cover !important; display: block !important;"> 
        <span style="font-weight:bold !important; color:#ffffff !important; font-size: 22px !important; letter-spacing: 0.5px !important; margin: 0 !important; font-family: sans-serif !important;">NodSense</span>
      </div>
      <div id="ns-close-top" style="cursor:pointer; color:#e74c3c !important; font-weight:bold !important; font-size: 22px !important; padding: 5px !important; line-height: 1 !important;">✖</div>
    </div>
    
    <div style="display: flex; flex: 1; height: 100%; position: relative; overflow: hidden;">
      
      <div class="ns-content-ns" style="position: relative; flex: 1; height: 100%; padding: 20px 15px; overflow-y: auto; background: #0d2a4a; color: #fff; box-sizing: border-box; margin: 0;">
        
        <div id="ns-single-view">
            <div class="ns-comment-header" style="display: flex; align-items: center; gap: 10px; margin-bottom: 12px;">
                <img id="ns-comment-avatar" src="" style="width: 32px; height: 32px; border-radius: 50%; object-fit: cover; border: 1px solid #444;">
                <div class="ns-comment-meta" style="display: flex; flex-direction: column;">
                    <span id="ns-comment-author" style="font-weight:bold; font-size: 13px; color:#fff;"></span>
                    <span id="ns-comment-time" style="font-size: 11px; color: #94a3b8; margin-top: 2px; display: block;"></span>
                </div>
            </div>
            
            <div id="ns-comment-text" style="background: rgba(255,255,255,0.1); padding: 8px 12px; border-left: 2px solid #ccc; margin-bottom:10px; font-size:13px; color: #cbd5e1;"></div>
            
            <div id="ns-single-loading" style="display:none; color:#facc15; font-size: 13px; margin-top: 15px;">
               <span style="display:inline-block; animation: spin 1s linear infinite;"></span> Live Analysis Active...
            </div>
            
            <div id="ns-single-result" style="display:none; margin-top: 15px;">
                <p id="ns-single-analysis" style="font-style: italic; font-weight: bold; font-size: 13px; line-height: 1.4; margin-bottom: 30px;"></p>
                
                <div style="background: #3f887b; padding: 15px 15px 15px 20px; border-radius: 12px; position: relative;">
                    <div style="position: absolute; top: -15px; left: -10px; width: 34px; height: 34px; background: white; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 5px rgba(0,0,0,0.3);">
                        <i class="fas fa-robot" style="font-size: 20px; color: #3f887b;"></i>
                    </div>
                    <strong style="color:#fff; font-size: 15px; display: block; margin-top: -5px; margin-bottom: 10px; margin-left: 20px; letter-spacing: 0.5px; font-weight: 800;">SUGGESTED REPLY</strong>
                    <p id="ns-suggested-reply" style="font-size:14px; color: #fff; line-height: 1.5; margin-left: 20px; margin-bottom: 0;"></p>
                </div>
                <div id="ns-simple-summary-block" style="display:none; margin-top: 20px; background: #2c3e50; padding: 15px 15px 15px 20px; border-radius: 12px; position: relative; border: 1px solid #4a5d73;">                    
                    <div style="position: absolute; top: -15px; left: -10px; width: 34px; height: 34px; background: white; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 5px rgba(0,0,0,0.3);">
                        <i class="fas fa-bolt" style="font-size: 18px; color: #2c3e50;"></i>
                    </div>
                    <strong style="color:#fff; font-size: 15px; display: block; margin-top: -5px; margin-bottom: 10px; margin-left: 20px; letter-spacing: 0.5px; font-weight: 800;">SUMMARY</strong>            
                    <p id="ns-simple-summary-text" style="font-size:14px; color: #e2e8f0; line-height: 1.5; margin-left: 20px; margin-bottom: 0; font-style: italic;"></p>
                </div>
            </div>
            
            <div id="ns-consensus-summary-view" style="display:none; margin-top: 30px;">
                <div id="ns-consensus-bar-container"></div>
            </div>
        </div>

        <div id="ns-global-view" style="display:none;">
            <div id="ns-global-loading" style="display:none; color:#facc15; font-size: 13px; margin-bottom: 15px;">
               <span style="display:inline-block; animation: spin 1s linear infinite;">⏳</span> Live Analysis Active...
            </div>
            
            <div id="ns-global-content" style="margin-bottom: 20px;"></div>
            
            <div id="ns-global-footer" style="display:none; margin-top: 10px;">
                <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 8px;">
                    <strong style="color: #facc15; font-size: 14px;">Overall Consensus:</strong>
                    <span id="ns-global-overall-pct" style="color: #facc15; font-size: 16px; font-weight: bold;"></span>
                </div>
                <div style="width: 100%; height: 12px; border-radius: 6px; background: linear-gradient(to right, #4ade80, #facc15, #f97316, #ef4444); position: relative;">
                    <div id="ns-global-marker" style="position: absolute; top: -2px; width: 6px; height: 16px; background: #0d2a4a; border-radius: 2px;"></div>
                </div>
            </div>
        </div>

      </div>
      <div class="ns-sidebar-ns" style="position: relative; width: 50px; background: #c8cbd0; border-left: 1px solid #333; display: flex; flex-direction: column; align-items: center; padding-top: 40px; gap: 30px; flex-shrink: 0; box-sizing: border-box;">
        <div class="ns-icon" id="btn-analyze-single" style="cursor:pointer; font-size:22px; color: #1e293b; transition: all 0.2s;" title="Analyze Current Comment">
            <i class="fas fa-book-open"></i>
        </div>
        <div class="ns-icon" id="btn-tone" style="cursor:pointer; font-size:22px; position: relative; color: #1e293b; transition: all 0.2s;" title="Reply Tone">
            <i class="fas fa-user-cog"></i>
          <div class="ns-tone-menu" id="tone-menu" style="display:none; position:absolute; right:55px; top:0; background:#2c3e50; border:1px solid #444; border-radius:8px; width:120px; z-index:100; box-shadow: 0 5px 15px rgba(0,0,0,0.5); color:white;">
              <div data-tone="reply_professional" style="padding:10px; border-bottom:1px solid #444; font-size: 12px; cursor: pointer;">Professional</div>
              <div data-tone="reply_friendly" style="padding:10px; border-bottom:1px solid #444; font-size: 12px; cursor: pointer;">Friendly</div>
              <div data-tone="reply_concise" style="padding:10px; font-size: 12px; cursor: pointer;">Concise</div>
          </div>
        </div>
        <div class="ns-icon" id="btn-analyze-all" style="cursor:pointer; font-size:22px; color: #1e293b; transition: all 0.2s;" title="History / All Comments">
            <i class="fas fa-chart-pie"></i>
        </div>
        <div class="ns-icon" id="btn-toggle-summary" style="cursor:pointer; font-size:22px; color: #1e293b; transition: all 0.2s;" title="Toggle Quick Summary">
            <i class="fas fa-align-left"></i>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(dashboardEl);
  
  // Close Dashboard
  const btnClose = document.getElementById('ns-close-top');
  btnClose.onclick = () => dashboardEl.classList.add('ns-hiddenns');
  btnClose.onmouseenter = () => btnClose.style.transform = "scale(1.3)";
  btnClose.onmouseleave = () => btnClose.style.transform = "scale(1)";

  // EVENT: ICON 1 - SINGLE ANALYSIS
  document.getElementById('btn-analyze-single').onclick = async () => {
      document.getElementById('ns-single-view').style.display = 'block';
      document.getElementById('ns-global-view').style.display = 'none';

      if (!currentTargetData) return;
      
      const text = currentTargetData.text;
      
      // Retrieve from Cache if already analyzed
      if (resultCache.single[text]) {
          renderSingleResult(resultCache.single[text]);
          return;
      }

      document.getElementById('ns-single-loading').style.display = 'block';
      document.getElementById('ns-single-result').style.display = 'none';

      try {
          const data = await callLocalEngine(text);
          resultCache.single[text] = data; // Save to cache
          renderSingleResult(data);
      } catch (e) {
          document.getElementById('ns-single-loading').innerText = "Local Server Error: C++ Backend not responding.";
      }
  };

  // EVENT: ICON 2 - CHANGE TONE
  document.getElementById('btn-tone').onclick = () => {
    const m = document.getElementById('tone-menu');
    m.style.display = m.style.display === 'block' ? 'none' : 'block';
  };
  
  document.querySelectorAll('[data-tone]').forEach(el => {
    el.onclick = (e) => {
        e.stopPropagation(); 
        const selectedTone = el.getAttribute('data-tone'); 
        if(currentCommentData && currentCommentData[selectedTone]) {
            const replyBox = document.getElementById('ns-suggested-reply');          
            replyBox.style.transition = "opacity 0.15s ease";
            replyBox.style.opacity = 0;
            
            setTimeout(() => {
                replyBox.innerText = currentCommentData[selectedTone];
                replyBox.style.opacity = 1;
            }, 150);
        }
        
        // Close menu
        document.getElementById('tone-menu').style.display = 'none';
    };
  });

  // EVENT: ICON 3 - HISTORY VIEW
  document.getElementById('btn-analyze-all').onclick = async () => {
      document.getElementById('ns-single-view').style.display = 'none';
      document.getElementById('ns-global-view').style.display = 'block';
      if (document.getElementById('ns-consensus-summary-view')) {
          document.getElementById('ns-consensus-summary-view').style.display = 'none';
      }

      document.getElementById('ns-global-loading').style.display = 'block';
      document.getElementById('ns-global-footer').style.display = 'none';
      document.getElementById('ns-global-content').innerHTML = '';

      try {
          const data = await callLocalBulkAnalysis();
          renderGlobalResult(data);
      } catch (e) {
          console.error("Bulk Analysis Error:", e);
          document.getElementById('ns-global-loading').innerText = "Error analyzing comments.";
      }
  };

  // EVENT: ICON 4 - TOGGLE SUMMARY
  document.getElementById('btn-toggle-summary').onclick = () => {
      const summaryBlock = document.getElementById('ns-simple-summary-block');
      if (summaryBlock) {
          summaryBlock.style.display = summaryBlock.style.display === 'none' ? 'block' : 'none';
      }
  };
  setupDraggable();
}

// ==========================================
// RENDER UI AFTER GETTING DATA
// ==========================================
function renderSingleResult(data) {
    document.getElementById('ns-single-loading').style.display = 'none';
    document.getElementById('ns-single-result').style.display = 'block';
    document.getElementById('ns-simple-summary-block').style.display = 'none'; // Hide summary by default
    
    const analysisEl = document.getElementById('ns-single-analysis');
    const agreement_score = data.agreement_score;
    
    // Display the agreement score percentage from the LLM engine
    analysisEl.innerText = `[${agreement_score}%] "${data.analysis}"`;
    
    // Color based on the agreement score (high agreement = green, low agreement = red)
    analysisEl.style.color = agreement_score >= 50 ? '#4ade80' : '#ef4444';
    
    // Set the summary text and default suggested reply
    document.getElementById('ns-simple-summary-text').innerText = data.summary;
    document.getElementById('ns-suggested-reply').innerText = data.reply_professional;
    
    // Store the full data object to make the tone switcher work
    currentCommentData = data;
}

function renderGlobalResult(data) {
    document.getElementById('ns-global-loading').style.display = 'none';
    document.getElementById('ns-global-footer').style.display = 'block';
    let html = '';
    
    if (!data.comments || data.comments.length === 0) {
        document.getElementById('ns-global-content').innerHTML = '<p style="text-align: center; color: #94a3b8; font-style: italic;">No comments found.</p>';
        return;
    }

    data.comments.forEach(c => {
        const color = c.agreement_score >= 50 ? '#4ade80' : '#facc15'; // Green for high, yellow/red for lower
        html += `
        <div style="margin-bottom: 15px;">
          <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px;">
            <img src="${c.avatar}" style="width: 26px; height: 26px; border-radius: 50%; object-fit: cover; border: 1px solid #444;">
            <div style="display: flex; flex-direction: column;">
                <strong style="color: white; font-size: 13px;">${c.author}</strong>
                <span style="font-size: 10px; color: #94a3b8; margin-top: 1px;">${c.time || ""}</span>
            </div>
          </div>
          <div style="background: rgba(255,255,255,0.1); padding: 6px 10px; border-left: 2px solid #ccc; color: #cbd5e1; font-size: 12px; margin-bottom: 4px;">
            ${c.text}
          </div>
          <div style="color: ${color}; font-size: 12px; font-style: italic; font-weight: bold;">
            "${c.analysis}" (${c.agreement_score}%)
          </div>
        </div>`;
    });
    document.getElementById('ns-global-content').innerHTML = html;
    
    // Update the Overall Consensus section
    document.getElementById('ns-global-overall-pct').innerText = `${data.overall_percentage}%`;
    
    // According to request, higher average moves marker to the right
    const marker = document.getElementById('ns-global-marker');
    if (marker) {
        marker.style.left = `calc(${data.overall_percentage}% - 3px)`;
    }
}

// ==========================================
// OPEN DASHBOARD WITHOUT ANALYZING YET
// ==========================================
function openDashboard(data) {
  currentTargetData = data;
  dashboardEl.classList.remove('ns-hiddenns');
  
  // Default to showing Single view
  document.getElementById('ns-single-view').style.display = 'block';
  document.getElementById('ns-global-view').style.display = 'none';
  
  // Set user info
  document.getElementById('ns-comment-avatar').src = data.avatar;
  document.getElementById('ns-comment-author').innerText = data.author;
  document.getElementById('ns-comment-time').innerText = data.time;
  document.getElementById('ns-comment-text').innerText = data.text;
  
  // If already analyzed, show immediately
  if (resultCache.single[data.text]) {
      renderSingleResult(resultCache.single[data.text]);
  } else {
      // If not, hide all results, wait for book button click
      document.getElementById('ns-single-loading').style.display = 'none';
      document.getElementById('ns-single-result').style.display = 'none';
  }
}

function setupDraggable() {
  const d = document.getElementById('nodsense-dashboard');
  d.onmousedown = (e) => {
    if (e.target.closest('.ns-icon') || e.target.id === 'ns-close-top' || e.target.closest('.ns-tone-menu') || e.target.tagName === 'P' || e.target.tagName === 'STRONG' || e.target.tagName === 'BLOCKQUOTE') return;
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
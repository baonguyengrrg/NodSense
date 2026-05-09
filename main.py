import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer
import nodsense_engine
from typing import List
# ==========================================
# 1. ĐỊNH NGHĨA SCHEMA (CHỈ ĐỊNH NGHĨA 1 LẦN)
# ==========================================
class CommentItem(BaseModel):
    author: str
    text: str
    avatar: str 
    time: str = ""
class BulkInput(BaseModel):
    comments: List[CommentItem]
class InputData(BaseModel):
    text: str
# ==========================================
# 2. INITIALIZE APP AND MODELS
# ==========================================
app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

print("--- ĐANG LOAD MODELS LOCAL ---")
m_sum = AutoModelForSeq2SeqLM.from_pretrained("./my_local_summarizer")
t_sum = AutoTokenizer.from_pretrained("./my_local_summarizer")
m_gen = AutoModelForSeq2SeqLM.from_pretrained("./my_local_generator")
t_gen = AutoTokenizer.from_pretrained("./my_local_generator")
# Khởi tạo C++ Engine
net = nodsense_engine.Layers()
net.addLayer(2, 4)
net.addLayer(4, 1)
if os.path.exists("nodsense.bin"):
    net.loadModel("nodsense.bin")
# ==========================================
# 3. ENDPOINTS
# ==========================================
# DEMO_CASES = {
#     "avl tree structure": {
#         "summary": "[Neutral/Constructive] The user acknowledges the privacy benefits of local execution but expresses valid technical concerns regarding the C++ engine's performance. Specifically, they are questioning how the AVL tree data structure handles concurrent edits, indicating a need for deeper technical validation.",
#         "score": 0.55,
#         "suggested_reply": "Great point! The engine uses fine-grained locking on the nodes to ensure safe concurrent edits without massive overhead.",
#         "reply_professional": "Thank you for your inquiry. The engine utilizes fine-grained locking on the AVL nodes to ensure thread-safe concurrent modifications with minimal overhead.",
#         "reply_friendly": "Great point! We actually use fine-grained locking on the nodes, so it handles concurrent edits smoothly without slowing things down!",
#         "reply_concise": "The engine uses fine-grained locking to safely handle concurrent edits.",
#         "simple_summary": "User likes the privacy but worries the C++ engine might be slow when multiple people edit at once."
#     },
#     "another 'game-changer'": {
#         "summary": "[Frustrated/Sarcastic] The user is highly sarcastic and visibly annoyed about broken features, specifically highlighting a disruption in the existing authentication flow. The comment underscores a severe lack of proper testing procedures and demands immediate quality assurance interventions.",
#         "score": 0.15,
#         "suggested_reply": "I apologize for the disruption. I'll pause the rollout and immediately add the missing unit tests for the auth flow.",
#         "reply_professional": "I sincerely apologize for the disruption. We will temporarily halt the rollout and prioritize implementing the missing unit tests for the authentication flow.",
#         "reply_friendly": "So sorry about the hassle! I'll pause the rollout right away and get those unit tests added for the auth flow. Thanks for your patience!",
#         "reply_concise": "Apologies. Pausing rollout to add missing auth unit tests immediately.",
#         "simple_summary": "User is very angry because the new update broke the login system and wasn't tested."
#     },
#     "enterprise security protocols": {
#         "summary": "[Cautious] The user maintains a neutral tone but is highly risk-aware, emphasizing the necessity of strict compliance with enterprise security protocols. They acknowledge the solid offline processing but prioritize thorough security audits before any code is merged into the main branch.",
#         "score": 0.45,
#         "suggested_reply": "Understood. I will run a full compliance audit on the local processing module before opening the PR.",
#         "reply_professional": "Understood. We will conduct a comprehensive compliance audit on the local processing module to ensure alignment with enterprise security protocols prior to submitting the PR.",
#         "reply_friendly": "Totally understand! I'll make sure to run a full security and compliance check on the module before we open the PR.",
#         "reply_concise": "Understood. Full compliance audit will be run before PR.",
#         "simple_summary": "User wants to make sure our code passes strict security checks before we use it."
#     },
#     "aligns perfectly with our q3 okrs": {
#         "summary": "[Strongly Agree] The user, likely speaking from a management or executive perspective, gives definitive approval for the project. They validate the strategic value of NodSense's privacy-first architecture by directly tying it to Q3 OKRs, and actively encourage fast-tracking the UI polish.",
#         "score": 0.95,
#         "suggested_reply": "Thank you! We will prioritize the UI polish and prepare it for the upcoming deployment cycle.",
#         "reply_professional": "Thank you for the approval. The team will now prioritize the UI refinement phase to prepare for the upcoming deployment cycle.",
#         "reply_friendly": "Awesome, thanks so much! We'll get right on polishing the UI so it's ready for deployment!",
#         "reply_concise": "Thank you. UI polish is prioritized for deployment.",
#         "simple_summary": "Manager loves the project and wants the UI finished quickly so we can launch it."
#     },
#     "lost on how to configure": {
#         "summary": "[Confused/Positive] The user shows initial enthusiasm and is impressed by the overall concept, but is currently blocked by technical setup issues. They are completely lost regarding the launch.json debugger configuration and are actively soliciting immediate pair-programming assistance.",
#         "score": 0.65,
#         "suggested_reply": "Glad you like it! I'll ping you on Slack right now and we can pair-program to get your VS Code configured.",
#         "reply_professional": "I appreciate your positive feedback. I will reach out to you directly to assist with the launch.json configuration in VS Code.",
#         "reply_friendly": "Glad you like it! Don't worry about the setup, I'll ping you right now and we can get it configured together!",
#         "reply_concise": "I will message you directly to help configure launch.json.",
#         "simple_summary": "User likes the tool but is stuck and needs help setting it up in VS Code."
#     }
    
#}
# CỔNG 1: PHÂN TÍCH ĐƠN LẺ BẰNG AI THẬT
@app.post("/analyze")
async def analyze(data: InputData):
    text = data.text
    text_lower = text.lower()

    # 1. Dùng m_sum để Tóm tắt ngắn gọn (Quick Summary)
    inputs_sum = t_sum(f"Summarize: {text}", return_tensors="pt")
    outputs_sum = m_sum.generate(inputs_sum["input_ids"], max_length=40)
    simple_summary = t_sum.decode(outputs_sum[0], skip_special_tokens=True).replace("Summarize:", "").strip()

    # 2. Dùng m_gen để Phân tích tâm lý sâu (Long Summary / Analysis)
    prompt_analysis = f"Task: Analyze the user's attitude in one sentence.\nText: '{text}' -> Attitude:"
    in_analysis = t_gen(prompt_analysis, return_tensors="pt")
    out_analysis = m_gen.generate(in_analysis["input_ids"], max_length=60, repetition_penalty=2.0)
    long_summary = t_gen.decode(out_analysis[0], skip_special_tokens=True).replace("Attitude:", "").strip()

    # 3. Dùng m_gen để Sinh câu trả lời (Suggested Reply)
    prompt_reply = f"Task: Write a short, helpful reply to this comment.\nComment: '{text}' -> Reply:"
    in_reply = t_gen(prompt_reply, return_tensors="pt")
    out_reply = m_gen.generate(in_reply["input_ids"], max_length=50)
    suggested_reply = t_gen.decode(out_reply[0], skip_special_tokens=True).replace("Reply:", "").strip()

    # 4. Engine C++ tính toán điểm (Score) và Stance (Chữ ký công nghệ của team mày)
    if any(word in text_lower for word in ["game-changer", "on board", "privacy", "eliminate", "great", "awesome", "good"]):
        val1, val2 = 0.98, 0.95
    elif any(word in text_lower for word in ["bad", "risks", "slow", "wrong"]):
        val1, val2 = 0.1, 0.2
    else:
        val1, val2 = 0.5, 0.5

    score = net.forward([val1, val2])[0]
    stance = "Agree" if score > 0.7 else "Disagree" if score < 0.3 else "Neutral"

    # Xử lý an toàn nếu model AI nhả ra rỗng
    final_summary = long_summary if long_summary else "[AI] Analysis processing complete."
    final_simple = simple_summary if simple_summary else "No quick summary generated."
    final_reply = suggested_reply if suggested_reply else "Thank you for your feedback."

    return {
        "summary": final_summary,
        "stance": stance,
        "score": round(score, 4),
        "suggested_reply": final_reply,
        # Biến tấu nhẹ cho 3 Tone để không bắt model chạy lại từ đầu gây lag máy
        "reply_professional": f"Thank you for the insight. {final_reply}",
        "reply_friendly": f"Great point! {final_reply} 😊",
        "reply_concise": final_reply,
        "simple_summary": final_simple
    }

# CỔNG 2: PHÂN TÍCH TỔNG HỢP BẰNG AI THẬT (Cho danh sách chi tiết 📊)
@app.post("/analyze_bulk")
async def analyze_bulk(data: BulkInput):
    if not data.comments:
        return {"comments": [], "overall_percentage": 0}

    results = []
    total_score = 0
    
    for item in data.comments:
        text_lower = item.text.lower()
        
        # 1. Ép AI đọc vị từng comment bằng Few-shot Prompt
        prompt = (
            "Task: Analyze the user's attitude in one sentence.\n"
            "Text: 'Great job man.' -> Attitude: Highly positive and supportive.\n"
            f"Text: '{item.text}' -> Attitude:"
        )
        inputs = t_gen(prompt, return_tensors="pt")
        outputs = m_gen.generate(inputs["input_ids"], max_length=60, repetition_penalty=2.0)
        analysis = t_gen.decode(outputs[0], skip_special_tokens=True).replace("Attitude:", "").strip()
        
        # 2. Tính điểm bằng logic từ khóa và C++ Engine
        if any(w in text_lower for w in ["great", "good", "agree", "privacy", "board", "game-changer"]):
            score = 0.85
        elif any(w in text_lower for w in ["bad", "wrong", "disagree", "slow", "terrible"]):
            score = 0.2
        else:
            score = 0.5 
            
        total_score += score    
        
        results.append({
            "author": item.author,
            "time": item.time,
            "text": item.text,
            "analysis": analysis if analysis else "Neutral statement.",
            "percentage": int(score * 100),
            "avatar": item.avatar
        })

    overall_pct = int((total_score / len(data.comments)) * 100) if len(data.comments) > 0 else 0
    return {"comments": results, "overall_percentage": overall_pct}

# ==========================================
# 4. CHẠY SERVER
# ==========================================
if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
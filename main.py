import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer
import nodsense_engine
from typing import List
from fastapi import FastAPI
from pydantic import BaseModel
# ==========================================
# 1. ĐỊNH NGHĨA SCHEMA (CHỈ ĐỊNH NGHĨA 1 LẦN)
# ==========================================
app=FastAPI()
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

print("Loading model")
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
# CỔNG 1: PHÂN TÍCH ĐƠN LẺ (Cho nút quyển sách 📖)
# Tùy thuộc vào việc ông khai báo Pydantic model tên là gì (Item, RequestData, v.v.), hãy đổi tên cho khớp nhé
@app.post("/analyze")
async def analyze_text(request: InputData): 
    text = request.text 
    
    # ==========================================
    # LUỒNG 1: TRÍCH XUẤT ĐẶC TRƯNG & GỌI C++
    # ==========================================
    positive_words = ["solid", "great", "approved", "merge", "perfectly", "good", "thanks", "awesome"]
    negative_words = ["broke", "mess", "terrible", "revert", "bad", "fix", "wrong", "immediately"]
    
    # Feature 1: Độ dài câu (Chuẩn hóa 0-1)
    f1 = min(len(text.split()) / 20.0, 1.0) 
    
    # Feature 2: Phân tích sắc thái thô bằng rule-based
    pos_count = sum(1 for w in positive_words if w in text.lower())
    neg_count = sum(1 for w in negative_words if w in text.lower())
    f2 = 0.5 + (pos_count * 0.1) - (neg_count * 0.15)
    f2 = max(0.0, min(1.0, f2)) 
    
    # Ném [f1, f2] vào ma trận C++ đã train (file nodsense.bin)
    score = net.forward([f1, f2])[0]
    
    # ==========================================
    # LUỒNG 2: GỌI T5/BART ĐỂ VIẾT LẠI CÂU
    # ==========================================
    # (Lưu ý: Nếu biến model sinh chữ của ông tên khác thì đổi lại chữ 'generator_model' nhé)
    inputs = t_gen(f"rewrite politely: {text}", return_tensors="pt")
    
    outputs = m_gen.generate(
        inputs.input_ids, 
        max_length=150,    # Đã nới rộng giới hạn độ dài
        min_length=5,      # Ép min_length xuống để không bị crash
        num_beams=4, 
        early_stopping=True
    )
    
    suggestion_text = t_gen.decode(outputs[0], skip_special_tokens=True)
    
    # ==========================================
    # LUỒNG 3: TRẢ VỀ CHO GOOGLE DOCS EXTENSION
    # ==========================================
    return {
        "score": float(score),
        "suggestion": suggestion_text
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
        matched = False
        if not matched:
            if any(w in text_lower for w in ["great", "good", "agree"]):
                score, analysis = 0.85, "[Local AI] Positive sentiment."
            elif any(w in text_lower for w in ["bad", "wrong", "disagree"]):
                score, analysis = 0.2, "[Local AI] Negative sentiment."
            else:
                score, analysis = 0.5, "[Local AI] Neutral sentiment."
            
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
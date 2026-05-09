import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer
import nodsense_engine
from typing import List

# 1. SCHEMA
class CommentItem(BaseModel):
    author: str
    text: str
    avatar: str 
    time: str = ""

class BulkInput(BaseModel):
    comments: List[CommentItem]

class InputData(BaseModel):
    text: str

# 2. INITIALIZE (Chỉ khai báo 1 lần duy nhất)
app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

print("Loading local AI models...")
# Giả sử thư mục model của ông đặt tên như vầy
m_gen = AutoModelForSeq2SeqLM.from_pretrained("./my_local_generator")
t_gen = AutoTokenizer.from_pretrained("./my_local_generator")

# Khởi tạo C++ Engine
net = nodsense_engine.Layers()
net.addLayer(2, 4)
net.addLayer(4, 1)
if os.path.exists("nodsense.bin"):
    net.loadModel("nodsense.bin")
    print("C++ Weights loaded.")

# 3. ENDPOINTS
@app.post("/analyze")
async def analyze_text(data: InputData):
    text = data.text
    
    # --- LUỒNG 1: C++ SCORING ---
    f1 = min(len(text.split()) / 20.0, 1.0)
    # Rule-based đơn giản để hỗ trợ C++
    pos_words = ["great", "good", "agree", "perfect", "thanks"]
    neg_words = ["bad", "wrong", "broken", "issue", "fail"]
    p_count = sum(1 for w in pos_words if w in text.lower())
    n_count = sum(1 for w in neg_words if w in text.lower())
    f2 = max(0.0, min(1.0, 0.5 + (p_count * 0.1) - (n_count * 0.1)))
    
    score_raw = net.forward([f1, f2])[0]
    final_score = float(score_raw)

    # --- LUỒNG 2: GENERATIVE AI ---
    prompt = f"Rewrite the following text professionally: '{text}'"
    inputs = t_gen(prompt, return_tensors="pt")
    outputs = m_gen.generate(
        **inputs, 
        max_length=128, 
        min_length=8, 
        num_beams=5, 
        no_repeat_ngram_size=2,
        early_stopping=True
    )
    suggestion = t_gen.decode(outputs[0], skip_special_tokens=True)

    return {
        "score": final_score,
        "suggestion": suggestion
    }

@app.post("/analyze_bulk")
async def analyze_bulk(data: BulkInput):
    results = []
    total_score = 0
    for item in data.comments:
        # Tạm thời dùng logic nhanh cho bulk
        f1 = min(len(item.text.split()) / 20.0, 1.0)
        score = net.forward([f1, 0.5])[0]
        total_score += score
        results.append({
            "author": item.author,
            "text": item.text,
            "percentage": int(score * 100),
            "analysis": "AI Analyzed"
        })
    overall = int((total_score / len(data.comments)) * 100) if data.comments else 0
    return {"comments": results, "overall_percentage": overall}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
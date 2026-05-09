import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer
import nodsense_engine

# 1. ĐỊNH NGHĨA KHUÔN DỮ LIỆU (PYDANTIC)
class RequestData(BaseModel):
    text: str

class CommentItem(BaseModel):
    author: str
    text: str
    avatar: str
    time: str = ""

class BulkInput(BaseModel):
    comments: List[CommentItem]

# 2. KHỞI TẠO SERVER & MODELS
app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

print("Loading local NLP model...")
generator_model = AutoModelForSeq2SeqLM.from_pretrained("./my_local_generator")
tokenizer = AutoTokenizer.from_pretrained("./my_local_generator")

print("Initializing C++ NodSense Engine...")
net = nodsense_engine.Layers()
net.addLayer(2, 4)
net.addLayer(4, 1)
if os.path.exists("nodsense.bin"):
    net.loadModel("nodsense.bin")
    print("C++ Weights loaded.")

# 3. ENDPOINTS
@app.post("/analyze")
async def analyze_text(request: RequestData):
    text = request.text
    
    # LUỒNG 1: C++ SCORING
    f1 = min(len(text.split()) / 20.0, 1.0)
    pos_words = ["great", "good", "agree", "perfect", "thanks"]
    neg_words = ["bad", "wrong", "broken", "issue", "fail"]
    p_count = sum(1 for w in pos_words if w in text.lower())
    n_count = sum(1 for w in neg_words if w in text.lower())
    f2 = max(0.0, min(1.0, 0.5 + (p_count * 0.1) - (n_count * 0.1)))
    
    score = net.forward([f1, f2])[0]
    final_score = round(float(score), 4)

    # LUỒNG 2: GENERATIVE AI
    prompt = f"paraphrase: Make this polite and professional - {text}"
    inputs = tokenizer(prompt, return_tensors="pt")
    
    outputs = generator_model.generate(
        inputs.input_ids, 
        max_length=100, 
        min_length=10, 
        num_beams=5,             # Tăng lượng nhánh tìm kiếm
        do_sample=True,          # Bắt buộc AI phải sáng tạo, không được lười
        temperature=0.7,         # Mức độ "nảy số" (0.7 là mức hoàn hảo cho viết lại)
        repetition_penalty=2.5,  # Phạt nặng việc copy/lặp lại từ cũ
        early_stopping=True
    )
    suggestion = tokenizer.decode(outputs[0], skip_special_tokens=True)
    
    # Một mẹo nhỏ: Nếu AI vẫn cứng đầu trả về y hệt câu gốc, thêm 1 rule fallback
    if suggestion.strip().lower() == text.strip().lower():
        suggestion = "Thank you for your feedback. Let's discuss this further to clarify the points."

    # CHỈ TRẢ VỀ ĐÚNG 2 BIẾN NÀY
    return {
        "score": final_score,
        "suggestion": suggestion
    }

@app.post("/analyze_bulk")
async def analyze_bulk(data: BulkInput):
    results = []
    total_score = 0
    count = 0
    
    for item in data.comments:
        f1 = min(len(item.text.split()) / 20.0, 1.0)
        score = net.forward([f1, 0.5])[0] 
        total_score += score
        count += 1
        
        results.append({
            "author": item.author,
            "text": item.text,
            "percentage": int(score * 100),
            "analysis": "AI Analyzed"
        })
        
    overall = int((total_score / count) * 100) if count > 0 else 0
    return {"comments": results, "overall_percentage": overall}
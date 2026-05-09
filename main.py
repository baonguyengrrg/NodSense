from fastapi import FastAPI
from pydantic import BaseModel
from transformers import AutoModelForCausalLM, AutoTokenizer
import torch
import os
import nodsense_engine  # Tên thư viện C++ sau khi compile

app = FastAPI()

class RequestData(BaseModel):
    text: str

# --- 1. KHỞI TẠO C++ ENGINE ---
print("Initializing C++ NodSense Engine...")
net = nodsense_engine.Layers()
# Cấu trúc mạng giả định: Input(2) -> Hidden(4) -> Output(1)
net.addLayer(2, 4)
net.addLayer(4, 1)

if os.path.exists("nodsense.bin"):
    net.loadModel("nodsense.bin")
    print("C++ Weights loaded.")
else:
    print("Warning: nodsense.bin not found. Please compile and run train.cpp first.")

# --- 2. KHỞI TẠO QWEN 2.5-1.5B ---
print("Loading Qwen 2.5-1.5B...")
model_id = "Qwen/Qwen2.5-1.5B-Instruct"

tokenizer = AutoTokenizer.from_pretrained(model_id)
# Sử dụng device_map="auto" để tự động tối ưu trên phần cứng
model = AutoModelForCausalLM.from_pretrained(
    model_id,
    torch_dtype="auto",
    device_map="auto"
)

@app.post("/analyze")
async def analyze(data: RequestData):
    # 1. Trích xuất đặc trưng để feed vào C++ (Giả lập logic của NodSense)
    words = data.text.split()
    f1 = min(len(words) / 20.0, 1.0)
    f2 = 0.5  # Feature mặc định
    
    # 2. C++ Engine xử lý và trả về điểm số
    cpp_score = net.forward([f1, f2])[0]
    
    # 3. Chuyển đổi điểm số thành Context cho Qwen
    status = "Tốt" if cpp_score >= 0.5 else "Cần cải thiện"
    prompt = (
        f"Hệ thống phân tích C++ chấm điểm đoạn văn bản sau là {cpp_score:.2f} ({status}).\n"
        f"Văn bản: '{data.text}'\n"
        f"Dựa vào điểm số này, hãy phân tích lỗi (nếu có) và đề xuất cách viết lại sao cho thuyết phục hơn."
    )

    messages = [
        {"role": "system", "content": "Bạn là trợ lý AI phân tích ngôn ngữ chuyên nghiệp."},
        {"role": "user", "content": prompt}
    ]
    
    text_input = tokenizer.apply_chat_template(
        messages,
        tokenize=False,
        add_generation_prompt=True
    )
    
    model_inputs = tokenizer([text_input], return_tensors="pt").to(model.device)
    
    generated_ids = model.generate(
        **model_inputs,
        max_new_tokens=256
    )
    
    # Lọc phần prompt ra khỏi output
    generated_ids = [
        output_ids[len(input_ids):] for input_ids, output_ids in zip(model_inputs.input_ids, generated_ids)
    ]
    
    response = tokenizer.batch_decode(generated_ids, skip_special_tokens=True)[0]

    return {
        "cpp_score": cpp_score,
        "qwen_analysis": response
    }
from fastapi import FastAPI
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware 
from transformers import AutoModelForCausalLM, AutoTokenizer
import torch
import math
import os
import nodsense_engine  # Tên thư viện C++ sau khi compile

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Cho phép tất cả các frontend/extension gọi vào
    allow_credentials=True,
    allow_methods=["*"],  # Quan trọng: Cho phép method OPTIONS
    allow_headers=["*"],
)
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
    
    # 3. Use Qwen to comprehensively analyze meaning, summary, score, and replies
    prompt = (
        f"Analyze the following comment: '{data.text}'.\n\n"
        f"Perform the following tasks:\n"
        f"1. Urgency Score: Provide a single integer number from 0 to 100 representing how much urgency the comment conveys. (Clearly read and give an absolutely correct and suitable output)\n"
        f"2. Meaning: Write a one-sentence analysis (max 20 words) explaining the comment's true intent and tone.\n"
        f"3. Summary: Write a brief, simple summary of what the comment is actually saying.\n"
        f"4. Professional Reply: Rewrite the comment in a formal, respectful, and constructive tone.\n"
        f"5. Friendly Reply: Rewrite the comment in a warm, collaborative, and approachable tone.\n"
        f"6. Concise Reply: Rewrite the comment to be as direct and brief as possible.\n\n"
        f"IMPORTANT: Start each section with its exact label (e.g., 'Urgency Score:', 'Meaning:', 'Summary:'). Do not include any other explanations or markdown formatting like asterisks."
    )

    messages = [
        {"role": "system", "content": "You are an expert AI assistant. Your task is to deeply analyze a comment's intent, summarize it, score its urgency, and provide three distinct rewritten versions."},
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
        max_new_tokens=600 # Increased token limit for all parts
    )
    
    # Filter out the prompt from the output
    generated_ids = [
        output_ids[len(input_ids):] for input_ids, output_ids in zip(model_inputs.input_ids, generated_ids)
    ]
    
    response_text = tokenizer.batch_decode(generated_ids, skip_special_tokens=True)[0]
    print("\nRAW QWEN OUTPUT:\n", response_text, "\n")

    # --- NEW: Advanced parsing for 6 structured parts & markdown removal ---
    import re
    def clean_text(text):
        text = text.replace('**', '').strip()
        # Remove trailing list artifacts like "\n3." or " \n 4." that leak from the prompt formulation
        text = re.sub(r'[\r\n\s]+\d+\.?\s*$', '', text).strip()
        return text

    outputs = {
        "score": "50",
        "meaning": "Could not parse meaning.",
        "summary": "Could not parse summary.",
        "professional": "Could not parse professional reply.",
        "friendly": "Could not parse friendly reply.",
        "concise": "Could not parse concise reply."
    }

    try:
        clean_response = response_text.replace('**', '')
        lower_response = clean_response.lower()
        
        sections = {
            "urgency_score": "urgency score:",
            "meaning": "meaning:",
            "summary": "summary:",
            "professional": "professional reply:",
            "friendly": "friendly reply:",
            "concise": "concise reply:"
        }
        
        # In case the model drops the space and outputs "urgencyscore:" 
        if "urgency score:" not in lower_response and "urgency_score:" in lower_response:
             sections["urgency_score"] = "urgency_score:"
        elif "agreement score:" not in lower_response and "1. score:" in lower_response:
             sections["agreement_score"] = "1. score:"
        elif "agreement score:" not in lower_response and "score:" in lower_response:
             sections["agreement_score"] = "score:"

        indices = {key: lower_response.find(label) for key, label in sections.items()}
        found_sections = sorted(
            [(key, index) for key, index in indices.items() if index != -1],
            key=lambda item: item[1]
        )

        for i, (key, start_index) in enumerate(found_sections):
            content_start = start_index + len(sections[key])
            content_end = found_sections[i + 1][1] if i + 1 < len(found_sections) else len(response_text)
            content = response_text[content_start:content_end].strip()
            # Remove any trailing numbers like "2." or "3." that might have been caught from the next section if it didn't match perfectly
            import re
            content = re.sub(r'[\r\n\s]*\d+\.?\s*$', '', content).strip()
            outputs[key] = clean_text(content)

    except Exception as e:
        print(f"Error parsing model response: {e}")

    import re
    try:
        # Extract the very first number from the urgency score text
        score_text = outputs.get("urgency_score", "50")
        match = re.search(r'\d+', score_text)
        if match:
            parsed_score = int(match.group())
            # If the model gives a score like 8 (out of 10), we might want to scale it, but prompt says 0 to 100.
            if parsed_score <= 10 and '100' not in score_text:
                # heuristics: if it gave a 1-10 score by mistake
                parsed_score *= 10
            safe_score = min(max(parsed_score, 0), 100)
        else:
            safe_score = max(0, min(100, int(cpp_score * 100)))
    except:
        safe_score = max(0, min(100, int(cpp_score * 100))) # fallback to c++

    # Package the data for the frontend with the new structure
    final_result = {
        "urgency_score": safe_score,
        "analysis": outputs["meaning"],
        "summary": outputs["summary"],
        "reply_professional": outputs["professional"],
        "reply_friendly": outputs["friendly"],
        "reply_concise": outputs["concise"]
    }
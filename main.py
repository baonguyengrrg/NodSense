import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer
import nodsense_engine

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

print("KHÔNG DÙNG PIPELINE")

m_sum = AutoModelForSeq2SeqLM.from_pretrained("./my_local_summarizer")
t_sum = AutoTokenizer.from_pretrained("./my_local_summarizer")

m_gen = AutoModelForSeq2SeqLM.from_pretrained("./my_local_generator")
t_gen = AutoTokenizer.from_pretrained("./my_local_generator")

net = nodsense_engine.Layers()
net.addLayer(2, 4)
net.addLayer(4, 1)
if os.path.exists("nodsense.bin"):
    net.loadModel("nodsense.bin")

class InputData(BaseModel):
    text: str

@app.post("/analyze")
async def analyze(data: InputData):
    score = net.forward([0.8, 0.7])[0]
    stance = "Agree" if score > 0.6 else "Disagree" if score < 0.4 else "Neutral"

    inputs = t_sum(data.text, return_tensors="pt", max_length=1024, truncation=True)
    summary_ids = m_sum.generate(inputs["input_ids"], max_length=50, min_length=10)
    summary = t_sum.decode(summary_ids[0], skip_special_tokens=True)

    prompt = f"Reply as {stance}: {data.text}"
    inputs_gen = t_gen(prompt, return_tensors="pt")
    reply_ids = m_gen.generate(inputs_gen["input_ids"], max_length=50)
    reply = t_gen.decode(reply_ids[0], skip_special_tokens=True)

    return {"summary": summary, "stance": stance, "score": round(score, 4), "suggested_reply": reply}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
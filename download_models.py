from transformers import AutoTokenizer, AutoModelForSeq2SeqLM
import os

def download_now(model_name, save_dir):
    print(f"--- Dang tai truc tiep: {model_name} ---")
    # Load model va tokenizer tu Hub
    tokenizer = AutoTokenizer.from_pretrained(model_name)
    model = AutoModelForSeq2SeqLM.from_pretrained(model_name)
    
    # Luu vao thu muc local
    os.makedirs(save_dir, exist_ok=True)
    model.save_pretrained(save_dir)
    tokenizer.save_pretrained(save_dir)
    print(f"Da luu thanh cong vao {save_dir}")

# Tai model tom tat (BART)
download_now("facebook/bart-large-cnn", "./my_local_summarizer")

# Tai model tao cau tra loi (T5)
download_now("google/flan-t5-base", "./my_local_generator")

print("\nModel da o trong folder Borneo.")
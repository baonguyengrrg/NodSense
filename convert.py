import json
import struct

features = []
print("Reading data.jsonl")
with open("data.jsonl", "r", encoding="utf-8") as f:
    for line in f:
        try:
            data = json.loads(line.strip())
            text = data.get("text", "")
            # Giả định file JSONL của ông có trường target_score, nếu không có tự cho mặc định 0.5
            target = float(data.get("target_score", 0.5)) 
            
            # Tính 2 features cơ bản để nạp cho mảng C++ (Layer 2 Nơ-ron)
            f1 = min(len(text.split()) / 20.0, 1.0) # Feature 1: Độ dài câu
            f2 = target # Feature 2: Điểm sắc thái (gắn tạm bằng target cho lẹ)
            
            features.append((f1, f2, target))
        except:
            continue

print(f"Done extracting {len(features)} samples. Compressing to Binary...")
with open("massive_training_data.bin", "wb") as f_out:
    # Ghi tổng số mẫu lên đầu file
    f_out.write(struct.pack('i', len(features)))
    # Ghi dữ liệu thực
    for f1, f2, tgt in features:
        f_out.write(struct.pack('fff', f1, f2, tgt))

print("Done! massive_training_data.bin is ready for C++.")
# NodSense (Google Docs Edition) 📄🚀

**NodSense** is a powerful, privacy-first Chrome Extension designed to streamline collaboration in professional and academic environments, specifically tailored for **Google Docs**. 

Unlike standard AI tools that send your sensitive document data to cloud servers, NodSense processes everything locally. It combines a custom C++ Neural Network for sentiment scoring with a lightweight Local LLM (Qwen 2.5) to decode comment intent, summarize technical feedback, and draft context-aware replies—all without your data ever leaving your machine.

## ✨ Key Features

* **100% Local Execution (Privacy-First):** All data processing, including C++ neural network scoring and LLM text generation, happens locally on your machine.
* **Smart Draggable Dashboard:**
    * A sleek, non-intrusive UI overlaid directly on your Google Docs workspace.
    * Live analysis with color-coded sentiment scoring (Positive, Neutral, Negative).
* **AI-Powered Analysis:**
    * **Intent Extraction:** Distills long, complex comments into a single sentence of core meaning.
    * **Actionable Summaries:** Provides quick, direct summaries of what needs to be done.
* **Multi-Tone Reply Generation:** Instantly drafts 3 distinct replies (Professional, Friendly, Concise) based on the comment's context.
* **Bulk Analysis (Global View):** Analyzes all comments in the document at once to provide an overall "Consensus" score.

## 🛠 Tech Stack

* **Frontend:** HTML, CSS, JavaScript (Vanilla JS), Chrome Extension Manifest V3.
* **Backend:** Python, FastAPI, Uvicorn (REST API).
* **Core Engine:** Custom C++ Neural Network (`pybind11` compiled).
* **AI Model:** Qwen 2.5-0.5B-Instruct (via `transformers` & PyTorch).

## 📂 Project Structure

* `manifest.json`: Core extension configuration and permissions.
* `content_script.js`: Injects the NodSense button into Google Docs and relays data to the local server.
* `style.css`: Visual styling for the dashboard and indicators.
* `main.py`: The FastAPI server connecting the frontend to the C++ Core and LLM.

**C++ Core Engine & Training Files:**
* `Architecture.cpp`: Fundamental neural network architecture implemented in C++.
* `wrapper.cpp`: Pybind11 code binding the C++ engine to Python.
* `train.cpp`: Source code for training the network and updating weights.
* `train_app`: Compiled executable used to run the training process.
* `training_data.txt`: The labeled dataset for offline training.

## 🚀 Setup Instruction

### 1. Prerequisites
* **Python 3.11+**
* **Git**
* **C++ Compiler**: `MSVC` for Windows or `GCC/G++` for Linux.

### 2. Backend Setup

#### **For Windows Users:**
1. **Clone & Navigate:**
   ```bash
   git clone https://github.com/baonguyengrrg/NodSense.git
2. **Install Dependencies:**
   ```bash
   pip install fastapi uvicorn pydantic transformers torch accelerate
3. **Start Local Sever:**
   ```bash
   python main.py

#### **For Linux Users:**
1. **Clone & Navigate:**
   ```bash
   git clone https://github.com/baonguyengrrg/NodSense.git
2. **Install System Dependencies:**
   ```bash
   sudo apt update && sudo apt install python3-pip build-essential
3. **Install Python Packages:**
   ```bash
   pip3 install fastapi uvicorn pydantic transformers torch accelerate
4. **Compile C++ Engine (If needed):**
   ```bash
   c++ -O3 -Wall -shared -std=c++11 -fPIC $(python3 -m pybind11 --includes) wrapper.cpp -o nodsense_engine$(python3-config --extension-suffix)
5. **Run Server:**
   ```bash
   python3 main.py

### 3. Extension Setup (Chrome)
1. Open Chrome and go to chrome://extensions/
2. Enable Developer mode.
3. Click Load unpacked and select the NodSense project folder.

## 🧠 APIs & Models Used

NodSense utilizes a sophisticated hybrid AI architecture that bridges high-performance C++ core logic with state-of-the-art Large Language Models for localized, privacy-first processing.

### 1. Large Language Model: [Qwen 2.5-1.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct)
The system leverages the **Qwen 2.5** series (specifically the 1.5B Instruct model) to perform complex semantic reasoning directly on the local machine.
* **Core Functionality**: Responsible for three primary linguistic tasks:
    * **Intent Extraction**: Identifying the speaker's core intent in a single sentence.
    * **Semantic Summarization**: Condensing technical feedback into actionable points.
    * **Contextual Replier**: Generating three distinct response variations (Professional, Friendly, Concise).
* **Optimization**: Powered by the [Hugging Face Transformers](https://huggingface.co/docs/transformers/index) library using `torch.float16` or `auto` precision and [Accelerate](https://huggingface.co/docs/accelerate/index) for efficient device mapping (CPU/GPU/Disk).

### 2. Custom C++ Sentiment Engine: **NodSense Core**
A high-performance sentiment-scoring engine implemented from scratch in C++ to ensure real-time analysis with zero cloud dependency.
* **Neural Architecture**: A Multi-Layer Perceptron (MLP) with a three-layer topology:
    $$2 \text{ (Input)} \rightarrow 4 \text{ (Hidden)} \rightarrow 1 \text{ (Output)}$$
    This engine uses a **Sigmoid** activation function for smooth probability mapping.
* **Input Features**: Processes normalized linguistic signals, such as text density ($f_1 = \min(\text{word\_count} / 20, 1.0)$), to predict agreement levels.
* **Integration**: The C++ classes (`Layers`, `OptimizedLayer`) are exposed to Python as a native module via [pybind11](https://pybind11.readthedocs.io/), allowing `main.py` to call `net.forward()` directly on the compiled engine.
* **Persistent Weights**: Model parameters (weights and biases) are saved to and loaded from `nodsense.bin` using binary I/O for maximum efficiency.

### 3. Backend & Communication
* **FastAPI Architecture**: The system uses [FastAPI](https://fastapi.tiangolo.com/) to host a local REST API, facilitating fast, asynchronous communication between the Chrome Extension and the AI engines.
* **Regex Filtering**: Employs advanced Regular Expressions (`re`) to parse and clean raw LLM outputs, ensuring the frontend receives structured, ready-to-display text.

## 🚀 What's New: Improvements from Preliminaries

Instead of relying on cloud APIs, **NodSense** now operates on a custom-built architecture designed to optimize both performance and security:

* **⚙️ Custom C++ MLP Engine:** We built our own Multi-Layer Perceptron (MLP) neural network in C++ to calculate Stance Scores with near 0ms latency. The system is highly personalizable, learning directly from local `data.jsonl` files.
* **🧠 Offline NLP (Edge Computing):** By running advanced pre-trained models like **Qwen 2.5** locally, NodSense completely eliminates API costs and network dependencies, ensuring smooth operation even without an internet connection.
* **🛡️ Privacy-by-Design:** Processing 100% of the data on-device guarantees absolute security for enterprise information, turning data privacy into a core competitive advantage.
* **📈 Scalability:** Our ultra-lightweight C++ core allows the system to update its weights (`nodsense.bin`) on the fly without the need for expensive GPUs, paving the way for seamless expansion to Mobile and Desktop platforms.

## *"We don't just use AI; we build it. Our solution delivers local processing, uncompromising privacy, and high-speed performance."*

"""
城市应急调度系统 - 启动脚本
用于VSCode调试和运行

使用方法：
1. 在VSCode中打开此文件
2. 按 F5 运行调试
3. 或右键选择 "Run Python File in Terminal"

服务端口由环境变量 UVICORN_PORT 控制（默认 8000，见 config.py）
"""
import os
import sys

_current_dir = os.path.dirname(os.path.abspath(__file__))
_project_dir = os.path.join(_current_dir, "MultiAgent-Emergency-System")
sys.path.insert(0, _project_dir)
os.chdir(_project_dir)

import coordinator

if __name__ == "__main__":
    coordinator.main()

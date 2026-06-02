import React from 'react';
import { Construction } from 'lucide-react';
import { motion } from 'framer-motion';

const UnderConstructionPage = ({ title }) => {
    return (
        <div className="flex flex-col items-center justify-center min-h-[70vh] text-center px-4">
            <motion.div
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.5 }}
                className="bg-white p-12 rounded-3xl shadow-xl flex flex-col items-center max-w-lg border border-gray-100"
            >
                <div className="w-24 h-24 bg-[#cbd5e1]/20 rounded-full flex items-center justify-center mb-6">
                    <Construction size={48} className="text-[#1e293b]" />
                </div>
                <h1 className="text-3xl font-bold text-gray-800 mb-4">{title}</h1>
                <p className="text-lg text-gray-600 mb-8">
                    This page is under construction and will be updated soon.
                </p>
                <div className="w-16 h-1 bg-[#47c67c] rounded-full"></div>
            </motion.div>
        </div>
    );
};

export default UnderConstructionPage;
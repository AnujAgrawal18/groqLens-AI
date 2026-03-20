import Groq from 'groq-sdk';
import { GROQ_API_KEY } from '../config';
import authService from '../services/AuthService';
import knowledgeGraphService from '../services/KnowledgeGraphService';

// Initialize Groq client
const groq = new Groq({ apiKey: GROQ_API_KEY });

// Initialize services
async function initServices() {
  const authInitialized = await authService.initialize();
  if (!authInitialized) {
    console.warn('Authentication service failed to initialize');
  } else {
    console.log('User authenticated:', authService.getUserId());
  }
  
  const graphInitialized = await knowledgeGraphService.initialize();
  if (!graphInitialized) {
    console.warn('Knowledge graph service failed to initialize');
  } else {
    console.log('Knowledge graph service initialized');
  }
}

// Call initialization when the extension starts
initServices();

// Store selected text that can be accessed when the popup opens
let selectedText: string = '';
let groqResponse: string = '';

// Function to query Groq API
async function queryGroq(text: string): Promise<string> {
  try {
    console.log('Making API request with Groq SDK');
    console.log('With API key (first few chars):', GROQ_API_KEY.substring(0, 8) + '...');

    const chatCompletion = await groq.chat.completions.create({
      messages: [
        {
          role: 'system',
          content: 'You are a helpful assistant that explains concepts concisely in 20 tokens or less.'
        },
        {
          role: 'user',
          content: `Explain briefly: "${text}"`
        }
      ],
      model: 'llama-3.3-70b-versatile',
      max_tokens: 20
    });

    console.log('API response received');
    return chatCompletion.choices[0]?.message?.content || '';
  } catch (error) {
    console.error('Detailed error calling Groq API:', error);
    return `API error: ${error instanceof Error ? error.message : 'Unknown error'}`;
  }
}

// New function for detailed analysis with higher token limit
async function getDetailedInsight(text: string): Promise<string> {
  try {
    console.log('Making detailed insight API request with Groq SDK');
    console.log('With API key (first few chars):', GROQ_API_KEY.substring(0, 8) + '...');

    const chatCompletion = await groq.chat.completions.create({
      messages: [
        {
          role: 'system',
          content: 'You are a helpful assistant that provides detailed analysis. Include relevant data, numbers, or chart descriptions if applicable.'
        },
        {
          role: 'user',
          content: `Provide a detailed insight about: "${text}"`
        }
      ],
      model: 'llama-3.3-70b-versatile',
      max_tokens: 200
    });

    console.log('Detailed API response received');
    return chatCompletion.choices[0]?.message?.content || '';
  } catch (error) {
    console.error('Detailed error calling Groq API:', error);
    return `API error: ${error instanceof Error ? error.message : 'Unknown error'}`;
  }
}

// Function to handle follow-up questions after a detailed insight
async function handleFollowUpQuestion(originalText: string, originalInsight: string, followUpQuestion: string): Promise<string> {
  try {
    console.log('Processing follow-up question:', followUpQuestion);

    const chatCompletion = await groq.chat.completions.create({
      messages: [
        {
          role: 'system',
          content: 'You are a helpful assistant analyzing text. Continue the conversation based on your previous analysis.'
        },
        {
          role: 'user',
          content: `Analyze this text: "${originalText}"`
        },
        {
          role: 'assistant',
          content: originalInsight
        },
        {
          role: 'user',
          content: followUpQuestion
        }
      ],
      model: 'llama-3.3-70b-versatile',
      max_tokens: 200
    });

    console.log('Follow-up API response received');
    return chatCompletion.choices[0]?.message?.content || '';
  } catch (error) {
    console.error('Error with follow-up question:', error);
    return `API error: ${error instanceof Error ? error.message : 'Unknown error'}`;
  }
}

// Function to save selected text with timestamp to storage
async function saveSelectedText(text: string, explanation: string) {
  try {
    // Get current date and URL
    const timestamp = new Date().toISOString();
    const selection = { text, explanation, timestamp };
    
    // Retrieve existing selections
    const result = await chrome.storage.local.get('selections');
    const selections = result.selections || [];
    
    // Add new selection and save back to storage
    selections.push(selection);
    await chrome.storage.local.set({ selections });
    
    // Add to knowledge graph if user is authenticated
    if (authService.isAuthenticated()) {
      try {
        await knowledgeGraphService.addSelection(text);
      } catch (error) {
        console.error('Failed to add selection to knowledge graph:', error);
      }
    }
    
    console.log('Saved selection:', selection);
    return selections;
  } catch (error) {
    console.error('Error saving selection:', error);
    return [];
  }
}

// Function to find semantically similar words (root words, variations, etc.)
function findSimilarWords(word: string): string[] {
  console.debug(`[debug] findSimilarWords called with: "${word}"`);
  // Convert to lowercase for case-insensitive matching
  const normalizedWord = word.toLowerCase().trim();
  
  // Generate common variations
  const variations: string[] = [normalizedWord];
  console.debug(`[debug] initial normalizedWord: "${normalizedWord}"`);
  
  // Handle common suffixes (simple implementation)
  if (normalizedWord.endsWith('s')) {
    // Plural -> singular
    variations.push(normalizedWord.slice(0, -1));
  } else {
    // Singular -> plural
    variations.push(`${normalizedWord}s`);
  }
  
  // Handle 'ing' form
  if (normalizedWord.endsWith('ing') && normalizedWord.length > 4) {
    // remove 'ing'
    const base = normalizedWord.slice(0, -3);
    variations.push(base);
    variations.push(`${base}e`); // handle 'e' drop (e.g., 'attracting' -> 'attract')
  } else {
    // Add 'ing' form
    if (normalizedWord.endsWith('e')) {
      // Drop the 'e' before adding 'ing'
      variations.push(`${normalizedWord.slice(0, -1)}ing`);
    } else {
      variations.push(`${normalizedWord}ing`);
    }
  }
  
  // Handle 'ed' form
  if (normalizedWord.endsWith('ed') && normalizedWord.length > 3) {
    // remove 'ed'
    const base = normalizedWord.slice(0, -2);
    variations.push(base);
    variations.push(`${base}e`); // handle 'e' drop (e.g., 'attracted' -> 'attract')
  } else {
    // Add 'ed' form
    if (normalizedWord.endsWith('e')) {
      variations.push(`${normalizedWord}d`);
    } else {
      variations.push(`${normalizedWord}ed`);
    }
  }
  
  // Handle 'ion'/'tion' endings (e.g., 'attraction' -> 'attract')
  if (normalizedWord.endsWith('ion') && normalizedWord.length > 4) {
    variations.push(normalizedWord.slice(0, -3));
    if (normalizedWord.endsWith('tion') && normalizedWord.length > 5) {
      variations.push(normalizedWord.slice(0, -4));
      variations.push(`${normalizedWord.slice(0, -4)}te`); // e.g., 'attraction' -> 'attract'
    }
  }
  console.debug(`[debug] variations before unique filter: ${variations.join(', ')}`);
  
  // Return unique variations
  const uniqueVars = [...new Set(variations)];
  console.debug(`[debug] unique variations: ${uniqueVars.join(', ')}`);
  return uniqueVars;
}

// Function to find a previous explanation for the selected text
async function findPreviousExplanation(text: string): Promise<{ text: string, explanation: string } | null> {
  console.log(`[debug] findPreviousExplanation called with: "${text}"`);
  // Explicitly use callback API and wrap in a Promise
  const result = await new Promise<{ selections?: Array<{ text: string; explanation: string; timestamp: string }> }>(resolve => {
    chrome.storage.local.get('selections', resolve);
  });
  const selections = result.selections || [];
  console.log(`[debug] loaded ${selections.length} selections from storage:`, selections);
  if (selections.length === 0) {
    console.log('[debug] no selections found, returning null');
    return null;
  }
  // Generate similar words
  const similarWords = findSimilarWords(text);
  console.log(`[debug] similarWords for "${text}":`, similarWords);

  // Search for a match and capture the stored explanation
  for (const selection of selections) {
    const stored = selection.text.toLowerCase().trim();
    if (stored === text.toLowerCase().trim()) {
      const rawExplanation = selection.explanation ?? '';
      // Strip any "Detailed Insight:" prefix to get the core insight
      const detailedInsight = rawExplanation.startsWith('Detailed Insight: ')
        ? rawExplanation.substring('Detailed Insight: '.length)
        : rawExplanation;
      console.log(`[debug] exact match for "${text}"; detailed insight="${detailedInsight}"`);
      return { text: selection.text, explanation: rawExplanation };
    }
    for (const variant of similarWords) {
      if (stored === variant) {
        const rawExplanation = selection.explanation ?? '';
        const detailedInsight = rawExplanation.startsWith('Detailed Insight: ')
          ? rawExplanation.substring('Detailed Insight: '.length)
          : rawExplanation;
        console.log(`[debug] semantic match for "${text}" via variant "${variant}"; detailed insight="${detailedInsight}"`);
        return { text: selection.text, explanation: rawExplanation };
      }
    }
  }
  console.log(`[debug] no match found for "${text}"`);
  return null;
}

// Add a new function to handle custom questions with or without images
async function handleCustomQuestion(question: string, context: string, imageData: string = ''): Promise<string> {
  try {
    console.log('Processing custom question:', question);

    let systemMessage = 'You are a helpful assistant that provides detailed and comprehensive answers.';
    if (context) {
      systemMessage += ` The user is looking at content related to: "${context}". Provide insights relevant to this context when possible.`;
    }

    const finalQuestion = imageData
      ? `${question} \n\n[Note: Image data provided but Groq doesn't support vision - describing image context: ${imageData}]`
      : question;

    const chatCompletion = await groq.chat.completions.create({
      messages: [
        {
          role: 'system',
          content: systemMessage
        },
        {
          role: 'user',
          content: finalQuestion
        }
      ],
      model: 'llama-3.3-70b-versatile',
      max_tokens: 1000
    });

    console.log('Custom question API response received');
    return chatCompletion.choices[0]?.message?.content || '';
  } catch (error) {
    console.error('Error processing custom question:', error);
    return `Error: ${error instanceof Error ? error.message : 'Unknown error occurred'}`;
  }
}

// Function to summarise full page content
async function getPageSummary(content: string): Promise<string> {
  try {
    console.log('Making page summary request with Groq SDK');

    const chatCompletion = await groq.chat.completions.create({
      messages: [
        { role: 'system', content: 'You are a helpful assistant that summarizes web page content concisely.' },
        { role: 'user', content: `Summarize the following web page content:
${content}` }
      ],
      model: 'llama-3.3-70b-versatile',
      max_tokens: 300
    });

    console.log('Page summary response received');
    return chatCompletion.choices[0]?.message?.content || '';
  } catch (error) {
    console.error('Error getting page summary:', error);
    return `Error: ${error instanceof Error ? error.message : 'Unknown error'}`;
  }
}

// Listen for messages from content script or popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // Handle summarisation requests from popup
  if (request.action === 'summarisePage') {
    const content = request.content || '';
    getPageSummary(content).then(summary => {
      sendResponse({ summary });
    }).catch(error => {
      console.error('Error generating page summary:', error);
      sendResponse({ error: error.message || 'Unknown error' });
    });
    return true; // Keep the message channel open for async response
  }
  if (request.action === 'setSelectedText' && request.text) {
    selectedText = request.text;
    console.log('Selected text:', selectedText);
    
    // Check for previous explanation
    findPreviousExplanation(selectedText).then(previousResult => {
      if (previousResult) {
        console.log(`Previous explanation for "${selectedText}":`, previousResult.explanation, `(matched stored "${previousResult.text}")`);
        
        // Send the previous explanation back to the content script
        const tabId = sender.tab?.id;
        if (tabId) {
          // First confirm the tab still exists
          chrome.tabs.get(tabId, (tab) => {
            if (chrome.runtime.lastError) {
              console.log('Tab no longer exists:', chrome.runtime.lastError.message);
              sendResponse({ success: true, hasPrevious: false });
              return;
            }
            
            // Tab exists, try to send message
            console.log('Sending setPreviousExplanation message to tab', tabId);
            chrome.tabs.sendMessage(tabId, {
              action: 'setPreviousExplanation',
              text: selectedText,
              previousText: previousResult.text,
              explanation: previousResult.explanation
            }).then(() => {
              console.log('Successfully sent previous explanation to tab');
              sendResponse({ success: true, hasPrevious: true, sent: true });
            }).catch(err => {
              console.error('Could not send previous explanation to tab:', err);
              chrome.runtime.lastError; // Clear any error
              sendResponse({ success: true, hasPrevious: true, sent: false, error: err.toString() });
            });
          });
        } else {
          console.log('No tabId available to send previous explanation');
          sendResponse({ success: true, hasPrevious: true, sent: false });
        }
      } else {
        // No previous result found
        console.log('No previous explanation found for:', selectedText);
        sendResponse({ success: true, hasPrevious: false });
      }
    }).catch(error => {
      console.error('Error checking for previous explanation:', error);
      sendResponse({ success: true, hasPrevious: false });
    });
    
    return true; // Keep the message channel open for the async response
  }
  else if (request.action === 'queryGroq') {
    // Store the tab ID for later use
    const tabId = sender.tab?.id;
    console.log('Received query request for:', request.text || selectedText);
    
    // Send immediate acknowledgment
    sendResponse({ received: true });
    
    // Use the text provided in the request, or fall back to the stored selectedText
    const textToQuery = request.text || selectedText;
    
    if (!textToQuery) {
      console.error('No text to query');
      return false;
    }
    
    // Query Groq API and save the result
    queryGroq(textToQuery).then(explanation => {
      groqResponse = explanation;
      console.log('Groq response:', groqResponse);
      
      // Save to storage with explanation
      saveSelectedText(textToQuery, groqResponse);
      
      // Safely send the explanation back to the content script
      if (tabId) {
        // Check if the tab still exists first
        chrome.tabs.get(tabId, (tab) => {
          if (chrome.runtime.lastError) {
            // Tab no longer exists
            console.log('Tab no longer exists:', chrome.runtime.lastError.message);
            return;
          }
          
          // Tab exists, try to send message
          chrome.tabs.sendMessage(tabId, {
            action: 'setgroqResponse',
            text: textToQuery,
            explanation: groqResponse
          }).catch(err => {
            // Handle error but don't crash
            console.log('Could not send message to tab:', err);
            chrome.runtime.lastError; // Clear any error
          });
        });
      }
    }).catch(error => {
      console.error('Failed to process request:', error);
      groqResponse = 'API error occurred';
      
      // Try to notify the content script about the error
      if (tabId) {
        chrome.tabs.get(tabId, (tab) => {
          if (!chrome.runtime.lastError) {
            chrome.tabs.sendMessage(tabId, {
              action: 'setgroqResponse',
              text: textToQuery,
              explanation: 'API error occurred',
              error: true
            }).catch(() => chrome.runtime.lastError); // Suppress errors
          }
        });
      }
    });
    
    return false; // We're handling the response separately
  }
  else if (request.action === 'detailedInsight') {
    // Store the tab ID for later use
    const tabId = sender.tab?.id;
    console.log('Received detailed insight request for:', request.text || selectedText);
    
    // Send immediate acknowledgment
    sendResponse({ received: true });
    
    // Use the text provided in the request, or fall back to the stored selectedText
    const textToQuery = request.text || selectedText;
    
    if (!textToQuery) {
      console.error('No text to query for detailed insight');
      return false;
    }
    
    // Query Groq API for detailed insight and save the result
    getDetailedInsight(textToQuery).then(detailedInsight => {
      // Save to storage with the detailed insight
      saveSelectedText(textToQuery, `Detailed Insight: ${detailedInsight}`);
      
      // Safely send the detailed insight back to the content script
      if (tabId) {
        // Check if the tab still exists first
        chrome.tabs.get(tabId, (tab) => {
          if (chrome.runtime.lastError) {
            // Tab no longer exists
            console.log('Tab no longer exists:', chrome.runtime.lastError.message);
            return;
          }
          
          // Tab exists, try to send message
          chrome.tabs.sendMessage(tabId, {
            action: 'setDetailedInsight',
            text: textToQuery,
            detailedInsight: detailedInsight
          }).catch(err => {
            // Handle error but don't crash
            console.log('Could not send message to tab:', err);
            chrome.runtime.lastError; // Clear any error
          });
        });
      }
    }).catch(error => {
      console.error('Failed to process detailed insight request:', error);
      
      // Try to notify the content script about the error
      if (tabId) {
        chrome.tabs.get(tabId, (tab) => {
          if (!chrome.runtime.lastError) {
            chrome.tabs.sendMessage(tabId, {
              action: 'setDetailedInsight',
              text: textToQuery,
              detailedInsight: 'API error occurred',
              error: true
            }).catch(() => chrome.runtime.lastError); // Suppress errors
          }
        });
      }
    });
    
    return false; // We're handling the response separately
  }
  else if (request.action === 'followUpQuestion') {
    // Store the tab ID for later use
    const tabId = sender.tab?.id;
    console.log('Received follow-up question:', request.question);
    
    // Send immediate acknowledgment
    sendResponse({ received: true });
    
    if (!request.originalText || !request.originalInsight || !request.question) {
      console.error('Missing required data for follow-up question');
      return false;
    }
    
    // Process the follow-up question without saving to storage
    handleFollowUpQuestion(
      request.originalText, 
      request.originalInsight, 
      request.question
    ).then(followUpResponse => {
      // Safely send the follow-up response back to the content script
      if (tabId) {
        chrome.tabs.get(tabId, (tab) => {
          if (chrome.runtime.lastError) {
            console.log('Tab no longer exists:', chrome.runtime.lastError.message);
            return;
          }
          
          chrome.tabs.sendMessage(tabId, {
            action: 'setFollowUpResponse',
            followUpResponse: followUpResponse
          }).catch(err => {
            console.log('Could not send follow-up message to tab:', err);
            chrome.runtime.lastError;
          });
        });
      }
    }).catch(error => {
      console.error('Failed to process follow-up question:', error);
      
      if (tabId) {
        chrome.tabs.get(tabId, (tab) => {
          if (!chrome.runtime.lastError) {
            chrome.tabs.sendMessage(tabId, {
              action: 'setFollowUpResponse',
              followUpResponse: 'Failed to process follow-up question',
              error: true
            }).catch(() => chrome.runtime.lastError);
          }
        });
      }
    });
    
    return false; // Handling asynchronously
  }
  else if (request.action === 'customQuestion') {
    console.log('Received custom question request');
    
    // Send immediate acknowledgment
    sendResponse({ received: true });
    
    // Process the question
    handleCustomQuestion(
      request.question,
      request.context || '',
      request.imageData || ''
    ).then(answer => {
      // Find the tab that sent the request
      const tabId = sender.tab?.id;
      if (!tabId) {
        console.error('No tab ID available for custom question response');
        return;
      }
      
      // Send the answer back to the content script
      chrome.tabs.sendMessage(tabId, {
        action: 'customQuestionResponse',
        answer: answer
      }).catch(err => {
        console.error('Failed to send custom question response:', err);
        chrome.runtime.lastError; // Clear any error
      });
    }).catch(error => {
      console.error('Error processing custom question:', error);
      
      // Try to send error back to content script
      const tabId = sender.tab?.id;
      if (tabId) {
        chrome.tabs.sendMessage(tabId, {
          action: 'customQuestionResponse',
          error: true,
          message: error.message || 'Unknown error'
        }).catch(() => chrome.runtime.lastError);
      }
    });
    
    return true; // Keep the message channel open for the async response
  }
  return false; // Not handling this message asynchronously
});

// Listen for messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'getSelectedText') {
    sendResponse({ 
      selectedText,
      groqResponse 
    });
    return false; // Already sent response
  } 
  else if (request.action === 'getSelections') {
    // Return all saved selections (this is async)
    chrome.storage.local.get('selections', (result) => {
      // Safely send response, handling possible errors
      try {
        sendResponse({ selections: result.selections || [] });
      } catch (error) {
        console.error('Error sending selections response:', error);
        chrome.runtime.lastError; // Clear any error
      }
    });
    return true; // Keep connection open for async response
  } 
  else if (request.action === 'clearSelections') {
    // Clear all saved selections (this is async)
    chrome.storage.local.remove('selections', () => {
      // Safely send response, handling possible errors
      try {
        sendResponse({ success: true });
      } catch (error) {
        console.error('Error sending clear response:', error);
        chrome.runtime.lastError; // Clear any error
      }
    });
    return true; // Keep connection open for async response
  }
  else if (request.action === 'queryButtonClick') {
    console.log('Query button clicked in popup');
    
    // Use the text provided in the request, or fall back to the stored selectedText
    const textToQuery = request.text || selectedText;
    
    if (!textToQuery) {
      sendResponse({ error: 'No text selected to query' });
      return false;
    }
    
    // Send immediate acknowledgment
    sendResponse({ received: true, processing: true });
    
    // Query Groq API and save the result
    queryGroq(textToQuery).then(explanation => {
      groqResponse = explanation;
      console.log('Groq response from button click:', groqResponse);
      
      // Save to storage with explanation
      saveSelectedText(textToQuery, groqResponse);
      
      // Send message to popup with the result
      chrome.runtime.sendMessage({
        action: 'queryResult',
        result: groqResponse
      }).catch(err => {
        console.log('Could not send query result to popup:', err);
      });
      
      console.log('Query completed:', groqResponse);
    }).catch(error => {
      console.error('Failed to process popup request:', error);
      groqResponse = 'API error occurred';
      
      // Send error message to popup
      chrome.runtime.sendMessage({
        action: 'queryResult',
        error: 'API error occurred'
      }).catch(err => {
        console.log('Could not send query error to popup:', err);
      });
    });
    
    return false; // We already sent an acknowledgment response
  }
  else if (request.action === 'detailedInsightButtonClick') {
    console.log('Detailed insight button clicked in popup');
    
    // Use the text provided in the request, or fall back to the stored selectedText
    const textToQuery = request.text || selectedText;
    
    if (!textToQuery) {
      sendResponse({ error: 'No text selected for detailed insight' });
      return false;
    }
    
    // Send immediate acknowledgment
    sendResponse({ received: true, processing: true });
    
    // Query Groq API for detailed insight
    getDetailedInsight(textToQuery).then(detailedInsight => {
      // Save the detailed insight to storage
      saveSelectedText(textToQuery, `Detailed Insight: ${detailedInsight}`);
      
      // Save for immediate fetch by popup
      groqResponse = detailedInsight;
      
      // Send message to popup with the result
      chrome.runtime.sendMessage({
        action: 'detailedInsightResult',
        result: detailedInsight
      }).catch(err => {
        console.log('Could not send detailed insight to popup:', err);
      });
      
      console.log('Detailed insight completed:', detailedInsight);
    }).catch(error => {
      console.error('Failed to process popup detailed insight request:', error);
      groqResponse = 'API error occurred';
      
      // Send error message to popup
      chrome.runtime.sendMessage({
        action: 'detailedInsightResult',
        error: 'API error occurred'
      }).catch(err => {
        console.log('Could not send detailed insight error to popup:', err);
      });
    });
    
    return false; // We already sent an acknowledgment response
  }
  else if (request.action === 'popupFollowUpQuestion') {
    console.log('Follow-up question from popup:', request.question);
    
    if (!request.originalText || !request.originalInsight || !request.question) {
      sendResponse({ error: 'Missing required data for follow-up question' });
      return false;
    }
    
    // Send immediate acknowledgment
    sendResponse({ received: true, processing: true });
    
    // Process the follow-up question without saving to storage
    handleFollowUpQuestion(
      request.originalText,
      request.originalInsight,
      request.question
    ).then(followUpResponse => {
      // Store for immediate fetch by popup
      groqResponse = followUpResponse;
      
      // Send message to popup with the result
      chrome.runtime.sendMessage({
        action: 'followUpResult',
        result: followUpResponse
      }).catch(err => {
        console.log('Could not send follow-up result to popup:', err);
      });
      
      console.log('Follow-up question completed:', followUpResponse);
    }).catch(error => {
      console.error('Failed to process popup follow-up question:', error);
      groqResponse = 'Failed to process follow-up question';
      
      // Send error message to popup
      chrome.runtime.sendMessage({
        action: 'followUpResult',
        error: 'Failed to process follow-up question'
      }).catch(err => {
        console.log('Could not send follow-up error to popup:', err);
      });
    });
    
    return false; // Already sent acknowledgment
  }
  return false; // Not handling this message asynchronously
});
